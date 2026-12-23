/**
 * How the app's data maps to database tables: one record per subject, unit, topic, estimate, resource, playlist video,
 * plan, version, pause, break, scheduled task, move, session, review, suggestion and so on. The same table list
 * generates the SQL schema (supabase/schema.sql), so the two cannot drift apart.
 *
 * Rules: every table has user_id (the owner) plus one key column (or none, for one row per user). A missing value is
 * NULL in the database and an absent field in the app. Timestamps are stored as timestamptz and read back as ISO
 * strings; dates are plain DATE (YYYY-MM-DD) so they never shift with time zones.
 */
import type {
  ActiveTimer, ActivityEvent, LectureState, ActivityKind, AppData, Attempt, Bookmark, KindCalibration, MissedDayRecord, PlanBreak, PlanTask, PlanVersion, Pause,
  PlaylistVideo, Question, Resource, ReviewSuggestion, SliceKey, StudyPlan, StudySession, Subtopic, Syllabus, Topic, TopicContent, TopicMeta, Unit, WeeklyReview,
} from '../types/models'

export type ColType = 'text' | 'int' | 'float' | 'bool' | 'date' | 'ts' | 'json'
export interface Col { name: string; type: ColType; notNull?: boolean }
export type Row = Record<string, unknown>

export interface TableSpec {
  table: string
  slice: SliceKey
  /** Key column next to user_id; null when there is one row per user. */
  key: string | null
  cols: Col[]
  /** Owning record: deleting it deletes this one (ON DELETE CASCADE). */
  parent?: { table: string; col: string; refCol: string }
  comment: string
  rows: (d: AppData) => Row[]
}

const c = (name: string, type: ColType, notNull = false): Col => ({ name, type, notNull })
const has = <T>(v: T | undefined | null): v is T => v !== undefined && v !== null

/** Drops absent values so a row and the object it came from compare equal. */
export function compact<T extends object>(o: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null) out[k] = v
  return out as T
}

/* ------------------------------------------------------------------ tables */

export const TABLES: TableSpec[] = [
  {
    table: 'subjects', slice: 'subjects', key: 'id', comment: 'Subjects (courses), with their colour slot and order.',
    cols: [c('id', 'text', true), c('name', 'text', true), c('short', 'text'), c('slot', 'int'), c('sort_order', 'float'), c('created_at', 'ts'), c('builtin', 'bool')],
    rows: (d) => d.subjects.map((s) => ({ id: s.id, name: s.name, short: s.short, slot: s.slot, sort_order: s.order, created_at: s.createdAt, builtin: s.builtin })),
  },
  {
    table: 'syllabi', slice: 'syllabi', key: 'subject_id', comment: "A subject's syllabus: where it came from and when it changed.",
    parent: { table: 'subjects', col: 'subject_id', refCol: 'id' },
    cols: [c('subject_id', 'text', true), c('source', 'json'), c('meta', 'json'), c('updated_at', 'ts'), c('edited_after_import', 'bool')],
    rows: (d) => {
      const ids = new Set(d.subjects.map((s) => s.id))
      return Object.values(d.syllabi).filter((s) => ids.has(s.subjectId)).map((s) => ({ subject_id: s.subjectId, source: s.source, meta: s.meta, updated_at: s.updatedAt, edited_after_import: s.editedAfterImport }))
    },
  },
  {
    table: 'units', slice: 'syllabi', key: 'id', comment: 'Units of a syllabus, in order.',
    parent: { table: 'syllabi', col: 'subject_id', refCol: 'subject_id' },
    cols: [c('id', 'text', true), c('subject_id', 'text', true), c('position', 'int', true), c('label', 'text'), c('title', 'text'), c('hours', 'text'), c('origin', 'text'), c('source', 'json'), c('flags', 'json')],
    rows: (d) => syllabiOf(d).flatMap((s) => s.units.map((u, i) => ({ id: u.id, subject_id: s.subjectId, position: i, label: u.label, title: u.title, hours: u.hours, origin: u.origin, source: u.source, flags: u.flags }))),
  },
  {
    table: 'topics', slice: 'syllabi', key: 'id', comment: 'Topics of a unit, in order, with their subtopics.',
    parent: { table: 'units', col: 'unit_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('unit_id', 'text', true), c('subject_id', 'text', true), c('position', 'int', true), c('number', 'text'), c('title', 'text', true), c('group_name', 'text'),
      c('origin', 'text'), c('source', 'json'), c('flags', 'json'), c('subtopics', 'json')],
    rows: (d) => syllabiOf(d).flatMap((s) => s.units.flatMap((u) => u.topics.map((t, i) => ({
      id: t.id, unit_id: u.id, subject_id: s.subjectId, position: i, number: t.number, title: t.title, group_name: t.group, origin: t.origin, source: t.source, flags: t.flags, subtopics: t.subtopics,
    })))),
  },
  {
    table: 'topic_details', slice: 'topicMeta', key: 'topic_id', comment: 'Description, priority, difficulty and prerequisites of a topic.',
    cols: [c('topic_id', 'text', true), c('description', 'text'), c('priority', 'text'), c('difficulty', 'text'), c('depends_on', 'json'), c('calibration_dismissed', 'json')],
    rows: (d) => Object.entries(d.topicMeta).map(([id, m]) => ({ topic_id: id, description: m.description, priority: m.priority, difficulty: m.difficulty, depends_on: m.dependsOn, calibration_dismissed: m.calibrationDismissed })),
  },
  {
    table: 'workload_estimates', slice: 'topicMeta', key: 'id', comment: "Every value a topic's reading estimate has had: the first is the original, the last is in use.",
    cols: [c('id', 'text', true), c('topic_id', 'text', true), c('seq', 'int', true), c('minutes', 'float', true), c('reason', 'text'), c('recorded_at', 'ts')],
    rows: (d) => Object.entries(d.topicMeta).flatMap(([id, m]) => m.estimates.map((e, i) => ({ id: `${id}#${i}`, topic_id: id, seq: i, minutes: e.min, reason: e.why, recorded_at: e.at || undefined }))),
  },
  {
    table: 'resources', slice: 'resources', key: 'id', comment: 'Learning resources you add: lectures, playlists, books, readings, PDFs, question sets, revision and custom.',
    cols: [c('id', 'text', true), c('position', 'int', true), c('title', 'text', true), c('type', 'text', true), c('subject_id', 'text', true), c('unit_id', 'text'), c('topic_id', 'text'), c('url', 'text'),
      c('file_ref', 'text'), c('duration_min', 'float'), c('duration_history', 'json'), c('priority', 'text'), c('notes', 'text'), c('status', 'text', true), c('completed_at', 'ts'),
      c('chapter', 'text'), c('pages', 'int'), c('questions', 'int'), c('has_video_list', 'bool'), c('created_at', 'ts'), c('updated_at', 'ts')],
    rows: (d) => d.resources.map((r, i) => ({
      id: r.id, position: i, title: r.title, type: r.type, subject_id: r.subjectId, unit_id: r.unitId, topic_id: r.topicId, url: r.url, file_ref: r.fileRef, duration_min: r.durationMin,
      duration_history: r.durationHistory, priority: r.priority, notes: r.notes, status: r.status, completed_at: r.completedAt, chapter: r.chapter, pages: r.pages, questions: r.questions,
      has_video_list: Array.isArray(r.videos) || undefined, created_at: r.createdAt, updated_at: r.updatedAt,
    })),
  },
  {
    table: 'playlist_videos', slice: 'resources', key: 'id', comment: 'Videos of a playlist, in order, with their length and whether watched.',
    parent: { table: 'resources', col: 'resource_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('resource_id', 'text', true), c('video_id', 'text', true), c('position', 'int', true), c('title', 'text'), c('seconds', 'float'), c('done', 'bool'), c('done_at', 'ts'), c('url', 'text'), c('unit_id', 'text'), c('topic_ids', 'json')],
    rows: (d) => d.resources.flatMap((r) => (r.videos ?? []).map((v, i) => ({ id: `${r.id}:${v.id}`, resource_id: r.id, video_id: v.id, position: i, title: v.title, seconds: v.sec, done: v.done, done_at: v.doneAt, url: v.url, unit_id: v.unitId, topic_ids: v.topicIds }))),
  },
  {
    table: 'topic_progress', slice: 'progress', key: 'topic_id', comment: 'Completion of each topic: status, when completed, revisions.',
    cols: [c('topic_id', 'text', true), c('status', 'text', true), c('completed_at', 'ts'), c('revision', 'bool'), c('revisions', 'json'), c('last_opened', 'ts')],
    rows: (d) => Object.entries(d.progress).map(([id, p]) => ({ topic_id: id, status: p.status, completed_at: p.completedAt, revision: p.revision, revisions: p.revisions, last_opened: p.lastOpened })),
  },
  {
    table: 'item_progress', slice: 'itemProgress', key: 'item_key', comment: "Workload completed per item (a topic's reading, a resource, a video), in minutes of its own estimate.",
    cols: [c('item_key', 'text', true), c('done_min', 'float', true), c('updated_at', 'ts')],
    rows: (d) => Object.entries(d.itemProgress).map(([k, p]) => ({ item_key: k, done_min: p.doneMin, updated_at: p.updatedAt })),
  },
  {
    table: 'topic_content', slice: 'content', key: 'topic_id', comment: 'Study material you wrote for a topic.',
    cols: [c('topic_id', 'text', true), c('objectives', 'json'), c('notes', 'text'), c('definitions', 'json'), c('equations', 'json'), c('diagrams', 'json'), c('examples', 'json'), c('solved', 'json'), c('related', 'json'), c('updated_at', 'ts')],
    rows: (d) => Object.values(d.content).map((x) => ({ topic_id: x.topicId, objectives: x.objectives, notes: x.notes, definitions: x.definitions, equations: x.equations, diagrams: x.diagrams, examples: x.examples, solved: x.solved, related: x.related, updated_at: x.updatedAt })),
  },
  {
    table: 'topic_notes', slice: 'notes', key: 'topic_id', comment: 'Personal notes on a topic.',
    cols: [c('topic_id', 'text', true), c('body', 'text'), c('updated_at', 'ts')],
    rows: (d) => Object.entries(d.notes).map(([id, n]) => ({ topic_id: id, body: n.text, updated_at: n.updatedAt })),
  },
  {
    table: 'lecture_positions', slice: 'classroom', key: 'lecture_key', comment: 'Course Classroom: where you left off in each lecture (a video of a playlist).',
    cols: [c('lecture_key', 'text', true), c('resource_id', 'text', true), c('video_id', 'text', true), c('position_sec', 'int'), c('updated_at', 'ts')],
    rows: (d) => Object.entries(d.classroom).map(([k, l]) => ({ lecture_key: k, resource_id: l.resourceId, video_id: l.videoId, position_sec: l.posSec, updated_at: l.updatedAt })),
  },
  {
    table: 'lecture_notes', slice: 'classroom', key: 'id', comment: 'Course Classroom: notes pinned to a moment of a lecture.',
    parent: { table: 'lecture_positions', col: 'lecture_key', refCol: 'lecture_key' },
    cols: [c('id', 'text', true), c('lecture_key', 'text', true), c('at_sec', 'int', true), c('body', 'text'), c('created_at', 'ts')],
    rows: (d) => Object.entries(d.classroom).flatMap(([k, l]) => l.notes.map((n) => ({ id: n.id, lecture_key: k, at_sec: n.sec, body: n.text, created_at: n.createdAt }))),
  },
  {
    table: 'lecture_bookmarks', slice: 'classroom', key: 'id', comment: 'Course Classroom: bookmarked moments of a lecture.',
    parent: { table: 'lecture_positions', col: 'lecture_key', refCol: 'lecture_key' },
    cols: [c('id', 'text', true), c('lecture_key', 'text', true), c('at_sec', 'int', true), c('label', 'text'), c('created_at', 'ts')],
    rows: (d) => Object.entries(d.classroom).flatMap(([k, l]) => l.bookmarks.map((b) => ({ id: b.id, lecture_key: k, at_sec: b.sec, label: b.label, created_at: b.createdAt }))),
  },
  {
    table: 'recall_checkpoints', slice: 'classroom', key: 'id', comment: 'Course Classroom: questions you set yourself at a moment of a lecture.',
    parent: { table: 'lecture_positions', col: 'lecture_key', refCol: 'lecture_key' },
    cols: [c('id', 'text', true), c('lecture_key', 'text', true), c('at_sec', 'int', true), c('prompt', 'text', true), c('answer', 'text'), c('last_result', 'text'), c('last_at', 'ts'), c('created_at', 'ts')],
    rows: (d) => Object.entries(d.classroom).flatMap(([k, l]) => l.checkpoints.map((x) => ({ id: x.id, lecture_key: k, at_sec: x.sec, prompt: x.prompt, answer: x.answer, last_result: x.lastResult, last_at: x.lastAt, created_at: x.createdAt }))),
  },
  {
    table: 'questions', slice: 'questions', key: 'id', comment: 'Your question bank.',
    cols: [c('id', 'text', true), c('position', 'int', true), c('subject_id', 'text', true), c('unit_id', 'text'), c('topic_id', 'text'), c('type', 'text'), c('difficulty', 'text'), c('marks', 'float'),
      c('statement', 'text'), c('options', 'json'), c('correct_option', 'int'), c('answer', 'text'), c('tolerance_pct', 'float'), c('answer_unit', 'text'), c('solution', 'text'), c('source', 'text'),
      c('previous_year', 'json'), c('created_at', 'ts'), c('updated_at', 'ts')],
    rows: (d) => d.questions.map((q, i) => ({
      id: q.id, position: i, subject_id: q.subjectId, unit_id: q.unitId, topic_id: q.topicId, type: q.type, difficulty: q.difficulty, marks: q.marks, statement: q.statement, options: q.options,
      correct_option: q.correctOption, answer: q.answer, tolerance_pct: q.tolerancePct, answer_unit: q.answerUnit, solution: q.solution, source: q.source, previous_year: q.previousYear, created_at: q.createdAt, updated_at: q.updatedAt,
    })),
  },
  {
    table: 'question_attempts', slice: 'attempts', key: 'id', comment: 'Each attempt at a question and its result.',
    cols: [c('id', 'text', true), c('position', 'int', true), c('question_id', 'text', true), c('attempted_at', 'ts'), c('response', 'text'), c('result', 'text'), c('mode', 'text')],
    rows: (d) => d.attempts.map((a, i) => ({ id: a.id, position: i, question_id: a.questionId, attempted_at: a.at, response: a.response, result: a.result, mode: a.mode })),
  },
  {
    table: 'bookmarks', slice: 'bookmarks', key: 'id', comment: 'Bookmarked topics, questions and resources.',
    cols: [c('id', 'text', true), c('position', 'int', true), c('kind', 'text', true), c('ref_id', 'text', true), c('bookmarked_at', 'ts')],
    rows: (d) => d.bookmarks.map((b, i) => ({ id: `${b.kind}:${b.id}`, position: i, kind: b.kind, ref_id: b.id, bookmarked_at: b.at })),
  },
  {
    table: 'activity_pace', slice: 'calibration', key: 'kind', comment: 'Approved planning pace per activity type, with its history (estimates themselves are never rewritten).',
    cols: [c('kind', 'text', true), c('factor', 'float', true), c('history', 'json'), c('dismissed', 'json')],
    rows: (d) => (Object.entries(d.calibration) as [ActivityKind, KindCalibration | undefined][]).filter(([, v]) => !!v).map(([k, v]) => ({ kind: k, factor: v!.factor, history: v!.history, dismissed: v!.dismissed })),
  },
  {
    table: 'study_plans', slice: 'plans', key: 'id', comment: 'Study plans: scope, original and current dates, status and preferences.',
    cols: [c('id', 'text', true), c('position', 'int', true), c('name', 'text', true), c('status', 'text', true), c('created_at', 'ts'), c('updated_at', 'ts'), c('scope', 'json', true),
      c('duration_days', 'int'), c('original_start', 'date'), c('original_end', 'date'), c('actual_start', 'date'), c('current_start', 'date'), c('current_end', 'date'), c('prefs', 'json'),
      c('version_id', 'text'), c('completed_at', 'ts'), c('archived_from', 'text')],
    rows: (d) => d.plans.map((p, i) => ({
      id: p.id, position: i, name: p.name, status: p.status, created_at: p.createdAt, updated_at: p.updatedAt, scope: p.scope, duration_days: p.durationDays, original_start: p.originalStart,
      original_end: p.originalEnd, actual_start: p.actualStart, current_start: p.currentStart, current_end: p.currentEnd, prefs: p.prefs, version_id: p.versionId, completed_at: p.completedAt, archived_from: p.archivedFrom,
    })),
  },
  {
    table: 'user_availability', slice: 'plans', key: 'plan_id', comment: "A plan's study time per weekday, daily limit and session length.",
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('plan_id', 'text', true), c('weekday_min', 'json', true), c('max_daily_min', 'float'), c('session_min', 'float'), c('buffer_days', 'int'), c('slots', 'text'), c('has_date_overrides', 'bool')],
    rows: (d) => d.plans.map((p) => ({ plan_id: p.id, weekday_min: p.availability.weekdayMin, max_daily_min: p.availability.maxDailyMin, session_min: p.availability.sessionMin, buffer_days: p.availability.bufferDays, slots: p.availability.slots, has_date_overrides: p.availability.dateMin ? true : undefined })),
  },
  {
    table: 'calendar_entries', slice: 'plans', key: 'id', comment: 'Different study time on particular dates of a plan.',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('plan_id', 'text', true), c('entry_date', 'date', true), c('minutes', 'float', true)],
    rows: (d) => d.plans.flatMap((p) => Object.entries(p.availability.dateMin ?? {}).map(([date, m]) => ({ id: `${p.id}:${date}`, plan_id: p.id, entry_date: date, minutes: m }))),
  },
  {
    table: 'plan_versions', slice: 'plans', key: 'id', comment: 'Each version of a plan (created, restarted, continued), with its schedule as first generated.',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('plan_id', 'text', true), c('n', 'int', true), c('created_at', 'ts'), c('reason', 'text'), c('start_date', 'date'), c('end_date', 'date'), c('baseline', 'json'),
      c('baseline_base', 'json'), c('planned_by_date', 'json'), c('total_min', 'float'), c('note', 'text')],
    rows: (d) => d.plans.flatMap((p) => p.versions.map((v) => ({
      id: v.id, plan_id: p.id, n: v.n, created_at: v.createdAt, reason: v.reason, start_date: v.start, end_date: v.end, baseline: v.baseline, baseline_base: v.baselineBase, planned_by_date: v.plannedByDate, total_min: v.totalMin, note: v.note,
    }))),
  },
  {
    table: 'pause_history', slice: 'plans', key: 'id', comment: 'Pauses of a plan and how each one was resumed.',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('plan_id', 'text', true), c('position', 'int', true), c('start_date', 'date', true), c('end_date', 'date'), c('reason', 'text'), c('resumed_on', 'date'), c('resume_mode', 'text')],
    rows: (d) => d.plans.flatMap((p) => p.pauses.map((x, i) => ({ id: x.id, plan_id: p.id, position: i, start_date: x.start, end_date: x.end, reason: x.reason, resumed_on: x.resumedOn, resume_mode: x.resume }))),
  },
  {
    table: 'break_records', slice: 'plans', key: 'id', comment: 'Planned breaks and holidays of a plan, and how each was handled.',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('plan_id', 'text', true), c('position', 'int', true), c('start_date', 'date', true), c('end_date', 'date', true), c('label', 'text'), c('mode', 'text'), c('created_at', 'ts'), c('added_days', 'int')],
    rows: (d) => d.plans.flatMap((p) => p.breaks.map((b, i) => ({ id: b.id, plan_id: p.id, position: i, start_date: b.start, end_date: b.end, label: b.label, mode: b.mode, created_at: b.createdAt, added_days: b.addedDays }))),
  },
  {
    table: 'scheduled_tasks', slice: 'planTasks', key: 'id', comment: 'Scheduled study tasks: estimated workload and workload completed (kept apart from actual time).',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('position', 'int', true), c('plan_id', 'text'), c('version_id', 'text'), c('item_key', 'text'), c('title', 'text', true), c('detail', 'text'), c('subject_id', 'text'),
      c('topic_id', 'text'), c('resource_id', 'text'), c('kind', 'text', true), c('task_date', 'date', true), c('original_date', 'date', true), c('estimate_min', 'float', true), c('done_min', 'float', true),
      c('status', 'text', true), c('completed_at', 'ts'), c('part', 'json'), c('scale', 'float'), c('pinned', 'bool'), c('manual', 'bool'), c('partial', 'json'), c('notes', 'text'), c('created_at', 'ts'), c('done_elsewhere', 'bool')],
    rows: (d) => {
      const plans = new Set(d.plans.map((p) => p.id))
      return d.planTasks.flatMap((t, i) => (t.planId && !plans.has(t.planId) ? [] : [{
        id: t.id, position: i, plan_id: t.planId, version_id: t.versionId, item_key: t.itemKey, title: t.title, detail: t.detail, subject_id: t.subjectId, topic_id: t.topicId, resource_id: t.resourceId,
        kind: t.kind, task_date: t.date, original_date: t.originalDate, estimate_min: t.estimateMin, done_min: t.doneMin, status: t.status, completed_at: t.completedAt, part: t.part, scale: t.scale,
        pinned: t.pinned, manual: t.manual, partial: t.partial, notes: t.notes, created_at: t.createdAt, done_elsewhere: t.doneElsewhere,
      }]))
    },
  },
  {
    table: 'rescheduled_activities', slice: 'planTasks', key: 'id', comment: 'Every move of a scheduled task: from, to, when and why.',
    parent: { table: 'scheduled_tasks', col: 'task_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('task_id', 'text', true), c('seq', 'int', true), c('from_date', 'date', true), c('to_date', 'date', true), c('moved_at', 'ts'), c('reason', 'text')],
    rows: (d) => {
      const plans = new Set(d.plans.map((p) => p.id))
      return d.planTasks.filter((t) => !t.planId || plans.has(t.planId)).flatMap((t) => (t.moves ?? []).map((m, i) => ({ id: `${t.id}:${i}`, task_id: t.id, seq: i, from_date: m.from, to_date: m.to, moved_at: m.at, reason: m.why })))
    },
  },
  {
    table: 'study_sessions', slice: 'sessions', key: 'id', comment: 'Actual study time, from the timer or entered by hand.',
    cols: [c('id', 'text', true), c('position', 'int', true), c('plan_id', 'text'), c('task_id', 'text'), c('subject_id', 'text'), c('topic_id', 'text'), c('label', 'text'), c('session_date', 'date', true),
      c('started_at', 'ts'), c('ended_at', 'ts'), c('minutes', 'float', true), c('source', 'text', true), c('note', 'text'), c('created_at', 'ts')],
    rows: (d) => d.sessions.map((s, i) => ({
      id: s.id, position: i, plan_id: s.planId, task_id: s.taskId, subject_id: s.subjectId, topic_id: s.topicId, label: s.label, session_date: s.date, started_at: s.start, ended_at: s.end,
      minutes: s.minutes, source: s.source, note: s.note, created_at: s.createdAt,
    })),
  },
  {
    table: 'active_timers', slice: 'timer', key: null, comment: 'The study timer that is running or paused, so it carries on across refreshes and devices.',
    cols: [c('timer_id', 'text', true), c('plan_id', 'text'), c('task_id', 'text'), c('subject_id', 'text'), c('topic_id', 'text'), c('label', 'text'), c('started_at', 'ts'), c('running_since_ms', 'float'), c('accumulated_ms', 'float', true)],
    rows: (d) => (d.timer ? [{ timer_id: d.timer.id, plan_id: d.timer.planId, task_id: d.timer.taskId, subject_id: d.timer.subjectId, topic_id: d.timer.topicId, label: d.timer.label, started_at: d.timer.startedAt, running_since_ms: d.timer.runningSince, accumulated_ms: d.timer.accumulatedMs }] : []),
  },
  {
    table: 'weekly_reviews', slice: 'reviews', key: 'id', comment: 'Saved weekly reviews: the figures and findings of a week.',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('position', 'int', true), c('plan_id', 'text', true), c('week_start', 'date', true), c('week_end', 'date', true), c('created_at', 'ts'), c('stats', 'json'), c('findings', 'json')],
    rows: (d) => reviewsOf(d).map((r, i) => ({ id: r.id, position: i, plan_id: r.planId, week_start: r.weekStart, week_end: r.weekEnd, created_at: r.createdAt, stats: r.stats, findings: r.findings })),
  },
  {
    table: 'calibration_suggestions', slice: 'reviews', key: 'id', comment: 'Suggested changes from a weekly review (including workload calibration), and whether applied or dismissed.',
    parent: { table: 'weekly_reviews', col: 'review_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('review_id', 'text', true), c('position', 'int', true), c('kind', 'text', true), c('body', 'text'), c('data', 'json'), c('status', 'text', true)],
    rows: (d) => reviewsOf(d).flatMap((r) => r.suggestions.map((s, i) => ({ id: s.id, review_id: r.id, position: i, kind: s.kind, body: s.text, data: s.data, status: s.status }))),
  },
  {
    table: 'missed_day_records', slice: 'missed', key: 'id', comment: 'Missed work and how it was handled (moved, spread, re-planned).',
    parent: { table: 'study_plans', col: 'plan_id', refCol: 'id' },
    cols: [c('id', 'text', true), c('plan_id', 'text', true), c('missed_dates', 'json'), c('tasks', 'int'), c('minutes', 'float'), c('resolution', 'text'), c('created_at', 'ts')],
    rows: (d) => {
      const plans = new Set(d.plans.map((p) => p.id))
      return d.missed.filter((m) => plans.has(m.planId)).map((m) => ({ id: m.id, plan_id: m.planId, missed_dates: m.dates, tasks: m.tasks, minutes: m.minutes, resolution: m.resolution, created_at: m.at }))
    },
  },
  {
    table: 'completion_history', slice: 'activity', key: 'id', comment: 'History of what you did: topics studied and completed, tasks done, sessions recorded, and so on.',
    cols: [c('id', 'text', true), c('happened_at', 'ts', true), c('tie', 'int', true), c('type', 'text', true), c('subject_id', 'text'), c('ref', 'text'), c('ok', 'bool')],
    // Identified by time and, for events in the same millisecond, their order then (so trimming old events never renumbers the rest).
    rows: (d) => {
      const seen = new Map<string, number>()
      return d.activity.map((a) => {
        const tie = seen.get(a.at) ?? 0
        seen.set(a.at, tie + 1)
        return { id: `${a.at}#${tie}`, happened_at: a.at, tie, type: a.type, subject_id: a.subjectId, ref: a.ref, ok: a.ok }
      })
    },
  },
  {
    table: 'user_settings', slice: 'prefs', key: null, comment: 'Reading preferences.',
    cols: [c('prefs', 'json', true)],
    rows: (d) => [{ prefs: d.prefs }],
  },
  {
    table: 'course_plan', slice: 'coursePlan', key: null, comment: 'Course Planner: the saved plan, one document per user (courses, ticked lectures, dates and settings).',
    cols: [c('state', 'json', true)],
    rows: (d) => (d.coursePlan ? [{ state: d.coursePlan }] : []),
  },
]

function syllabiOf(d: AppData): Syllabus[] {
  const ids = new Set(d.subjects.map((s) => s.id))
  return Object.values(d.syllabi).filter((s) => ids.has(s.subjectId))
}

function reviewsOf(d: AppData): WeeklyReview[] {
  const plans = new Set(d.plans.map((p) => p.id))
  return d.reviews.filter((r) => plans.has(r.planId))
}

export const TABLE_BY_NAME = new Map(TABLES.map((t) => [t.table, t]))
export const TABLES_OF = (slice: SliceKey) => TABLES.filter((t) => t.slice === slice)

/* -------------------------------------------------- rows back into app data */

const byPos = (a: Row, b: Row) => (a.position as number) - (b.position as number)
const bySeq = (a: Row, b: Row) => (a.seq as number) - (b.seq as number)
const groupBy = (rows: Row[], col: string) => {
  const m = new Map<string, Row[]>()
  for (const r of rows) {
    const k = r[col] as string
    const l = m.get(k)
    if (l) l.push(r)
    else m.set(k, [r])
  }
  return m
}
const str = (v: unknown) => (has(v) ? (v as string) : undefined)
const num = (v: unknown) => (has(v) ? Number(v) : undefined)
const bool = (v: unknown) => (has(v) ? Boolean(v) : undefined)

/** Database values back into the app's shapes: timestamps as ISO strings (so they compare as text), dates as YYYY-MM-DD. */
export function normaliseRow(spec: TableSpec, r: Row): Row {
  const out: Row = {}
  for (const col of spec.cols) {
    const v = r[col.name]
    if (!has(v)) continue
    if (col.type === 'ts') out[col.name] = new Date(v as string).toISOString()
    else if (col.type === 'date') out[col.name] = String(v).slice(0, 10)
    else if (col.type === 'int' || col.type === 'float') out[col.name] = Number(v)
    else out[col.name] = v
  }
  return out
}

/** Rebuilds every slice from table rows (already normalised). */
export function assemble(t: Record<string, Row[]>): Partial<AppData> {
  const get = (name: string) => t[name] ?? []
  const out: Partial<AppData> = {}

  out.subjects = get('subjects').map((r) => compact({ id: str(r.id)!, name: str(r.name)!, short: str(r.short) ?? '', slot: num(r.slot) ?? 0, order: num(r.sort_order) ?? 0, createdAt: str(r.created_at) ?? '', builtin: bool(r.builtin) }))
    .sort((a, b) => a.order - b.order)

  const units = groupBy(get('units'), 'subject_id')
  const topics = groupBy(get('topics'), 'unit_id')
  out.syllabi = {}
  for (const r of get('syllabi')) {
    const sid = str(r.subject_id)!
    const us: Unit[] = (units.get(sid) ?? []).sort(byPos).map((u) => compact({
      id: str(u.id)!, label: str(u.label) ?? '', title: str(u.title) ?? '', hours: str(u.hours), origin: (str(u.origin) ?? 'manual') as Unit['origin'], source: u.source as Unit['source'], flags: u.flags as string[] | undefined,
      topics: (topics.get(str(u.id)!) ?? []).sort(byPos).map((x) => compact({
        id: str(x.id)!, number: str(x.number), title: str(x.title)!, group: str(x.group_name), subtopics: (x.subtopics as Subtopic[] | undefined) ?? [], origin: (str(x.origin) ?? 'manual') as Topic['origin'],
        source: x.source as Topic['source'], flags: x.flags as string[] | undefined,
      }) as Topic),
    }) as Unit)
    out.syllabi[sid] = compact({ subjectId: sid, units: us, source: r.source as Syllabus['source'], meta: r.meta as Syllabus['meta'], updatedAt: str(r.updated_at) ?? '', editedAfterImport: bool(r.edited_after_import) }) as Syllabus
  }

  const estimates = groupBy(get('workload_estimates'), 'topic_id')
  out.topicMeta = {}
  for (const r of get('topic_details')) {
    const id = str(r.topic_id)!
    out.topicMeta[id] = compact({
      description: str(r.description), estimates: (estimates.get(id) ?? []).sort(bySeq).map((e) => ({ min: num(e.minutes)!, at: str(e.recorded_at) ?? '', why: str(e.reason) ?? '' })),
      priority: str(r.priority) as TopicMeta['priority'], difficulty: str(r.difficulty) as TopicMeta['difficulty'], dependsOn: r.depends_on as string[] | undefined, calibrationDismissed: r.calibration_dismissed as TopicMeta['calibrationDismissed'],
    }) as TopicMeta
  }
  for (const [id, list] of estimates) if (!out.topicMeta[id]) out.topicMeta[id] = { estimates: list.sort(bySeq).map((e) => ({ min: num(e.minutes)!, at: str(e.recorded_at) ?? '', why: str(e.reason) ?? '' })) }

  const videos = groupBy(get('playlist_videos'), 'resource_id')
  out.resources = get('resources').sort(byPos).map((r) => {
    const vs = (videos.get(str(r.id)!) ?? []).sort(byPos).map((v) => compact({ id: str(v.video_id)!, title: str(v.title) ?? '', sec: num(v.seconds) ?? 0, done: Boolean(v.done), doneAt: str(v.done_at), url: str(v.url), unitId: str(v.unit_id), topicIds: (v.topic_ids as string[] | null) ?? undefined }) as PlaylistVideo)
    return compact({
      id: str(r.id)!, title: str(r.title)!, type: str(r.type) as Resource['type'], subjectId: str(r.subject_id)!, unitId: str(r.unit_id), topicId: str(r.topic_id), url: str(r.url), fileRef: str(r.file_ref),
      durationMin: num(r.duration_min), durationHistory: r.duration_history as Resource['durationHistory'], priority: str(r.priority) as Resource['priority'], notes: str(r.notes), status: (str(r.status) ?? 'not-started') as Resource['status'],
      completedAt: str(r.completed_at), chapter: str(r.chapter), pages: num(r.pages), questions: num(r.questions), videos: r.has_video_list || vs.length ? vs : undefined, createdAt: str(r.created_at) ?? '', updatedAt: str(r.updated_at) ?? '',
    }) as Resource
  })

  out.progress = Object.fromEntries(get('topic_progress').map((r) => [str(r.topic_id)!, compact({ status: str(r.status) as never, completedAt: str(r.completed_at), revision: bool(r.revision), revisions: r.revisions as string[] | undefined, lastOpened: str(r.last_opened) })]))
  out.itemProgress = Object.fromEntries(get('item_progress').map((r) => [str(r.item_key)!, { doneMin: num(r.done_min) ?? 0, updatedAt: str(r.updated_at) ?? '' }]))
  out.content = Object.fromEntries(get('topic_content').map((r) => [str(r.topic_id)!, {
    topicId: str(r.topic_id)!, objectives: (r.objectives as string[]) ?? [], notes: str(r.notes) ?? '', definitions: (r.definitions as TopicContent['definitions']) ?? [], equations: (r.equations as TopicContent['equations']) ?? [],
    diagrams: (r.diagrams as TopicContent['diagrams']) ?? [], examples: (r.examples as TopicContent['examples']) ?? [], solved: (r.solved as TopicContent['solved']) ?? [], related: (r.related as string[]) ?? [], updatedAt: str(r.updated_at) ?? '',
  } as TopicContent]))
  out.notes = Object.fromEntries(get('topic_notes').map((r) => [str(r.topic_id)!, { text: str(r.body) ?? '', updatedAt: str(r.updated_at) ?? '' }]))
  out.questions = get('questions').sort(byPos).map((r) => compact({
    id: str(r.id)!, subjectId: str(r.subject_id)!, unitId: str(r.unit_id), topicId: str(r.topic_id), type: str(r.type) as Question['type'], difficulty: str(r.difficulty) as Question['difficulty'], marks: num(r.marks),
    statement: str(r.statement) ?? '', options: r.options as string[] | undefined, correctOption: num(r.correct_option), answer: str(r.answer), tolerancePct: num(r.tolerance_pct), answerUnit: str(r.answer_unit),
    solution: str(r.solution), source: str(r.source), previousYear: r.previous_year as Question['previousYear'], createdAt: str(r.created_at) ?? '', updatedAt: str(r.updated_at) ?? '',
  }) as Question)
  out.attempts = get('question_attempts').sort(byPos).map((r) => ({ id: str(r.id)!, questionId: str(r.question_id)!, at: str(r.attempted_at) ?? '', response: str(r.response) ?? '', result: str(r.result) as Attempt['result'], mode: str(r.mode) as Attempt['mode'] }))
  const lnotes = groupBy(get('lecture_notes'), 'lecture_key')
  const lmarks = groupBy(get('lecture_bookmarks'), 'lecture_key')
  const lchecks = groupBy(get('recall_checkpoints'), 'lecture_key')
  const bySecRow = (a: Row, b: Row) => (num(a.at_sec) ?? 0) - (num(b.at_sec) ?? 0) || String(a.created_at).localeCompare(String(b.created_at))
  out.classroom = {}
  for (const r of get('lecture_positions')) {
    const k = str(r.lecture_key)!
    out.classroom[k] = {
      resourceId: str(r.resource_id)!, videoId: str(r.video_id)!, posSec: num(r.position_sec) ?? 0, updatedAt: str(r.updated_at) ?? '',
      notes: (lnotes.get(k) ?? []).sort(bySecRow).map((n) => ({ id: str(n.id)!, sec: num(n.at_sec) ?? 0, text: str(n.body) ?? '', createdAt: str(n.created_at) ?? '' })),
      bookmarks: (lmarks.get(k) ?? []).sort(bySecRow).map((b) => compact({ id: str(b.id)!, sec: num(b.at_sec) ?? 0, label: str(b.label), createdAt: str(b.created_at) ?? '' })),
      checkpoints: (lchecks.get(k) ?? []).sort(bySecRow).map((x) => compact({
        id: str(x.id)!, sec: num(x.at_sec) ?? 0, prompt: str(x.prompt) ?? '', answer: str(x.answer), lastResult: str(x.last_result) as LectureState['checkpoints'][number]['lastResult'], lastAt: str(x.last_at), createdAt: str(x.created_at) ?? '',
      })),
    } as LectureState
  }
  out.bookmarks = get('bookmarks').sort(byPos).map((r) => ({ kind: str(r.kind) as Bookmark['kind'], id: str(r.ref_id)!, at: str(r.bookmarked_at) ?? '' }))
  out.calibration = Object.fromEntries(get('activity_pace').map((r) => [str(r.kind)!, compact({ factor: num(r.factor) ?? 1, history: (r.history as KindCalibration['history']) ?? [], dismissed: r.dismissed as KindCalibration['dismissed'] }) as KindCalibration]))

  const avail = new Map(get('user_availability').map((r) => [str(r.plan_id)!, r]))
  const dates = groupBy(get('calendar_entries'), 'plan_id')
  const versions = groupBy(get('plan_versions'), 'plan_id')
  const pauses = groupBy(get('pause_history'), 'plan_id')
  const breaks = groupBy(get('break_records'), 'plan_id')
  out.plans = get('study_plans').sort(byPos).map((r) => {
    const id = str(r.id)!
    const a = avail.get(id) ?? {}
    const dm = dates.get(id)
    return compact({
      id, name: str(r.name)!, status: str(r.status) as StudyPlan['status'], createdAt: str(r.created_at) ?? '', updatedAt: str(r.updated_at) ?? '', scope: r.scope as StudyPlan['scope'],
      durationDays: num(r.duration_days) ?? 0, originalStart: str(r.original_start)!, originalEnd: str(r.original_end)!, actualStart: str(r.actual_start), currentStart: str(r.current_start)!, currentEnd: str(r.current_end)!,
      availability: compact({
        weekdayMin: (a.weekday_min as number[]) ?? [0, 0, 0, 0, 0, 0, 0], maxDailyMin: num(a.max_daily_min), sessionMin: num(a.session_min) ?? 60, bufferDays: num(a.buffer_days) ?? 0, slots: str(a.slots),
        dateMin: a.has_date_overrides || dm?.length ? Object.fromEntries((dm ?? []).map((x) => [str(x.entry_date)!, num(x.minutes)!])) : undefined,
      }),
      prefs: r.prefs as StudyPlan['prefs'],
      pauses: (pauses.get(id) ?? []).sort(byPos).map((x) => compact({ id: str(x.id)!, start: str(x.start_date)!, end: str(x.end_date), reason: str(x.reason), resumedOn: str(x.resumed_on), resume: str(x.resume_mode) as Pause['resume'] }) as Pause),
      breaks: (breaks.get(id) ?? []).sort(byPos).map((x) => compact({ id: str(x.id)!, start: str(x.start_date)!, end: str(x.end_date)!, label: str(x.label), mode: str(x.mode) as PlanBreak['mode'], createdAt: str(x.created_at) ?? '', addedDays: num(x.added_days) }) as PlanBreak),
      versions: (versions.get(id) ?? []).sort((x, y) => num(x.n)! - num(y.n)!).map((v) => compact({
        id: str(v.id)!, n: num(v.n)!, createdAt: str(v.created_at) ?? '', reason: str(v.reason) as PlanVersion['reason'], start: str(v.start_date)!, end: str(v.end_date)!, baseline: (v.baseline as Record<string, number>) ?? {},
        baselineBase: v.baseline_base as Record<string, number> | undefined, plannedByDate: (v.planned_by_date as Record<string, number>) ?? {}, totalMin: num(v.total_min) ?? 0, note: str(v.note),
      }) as PlanVersion),
      versionId: str(r.version_id) ?? '', completedAt: str(r.completed_at), archivedFrom: str(r.archived_from) as StudyPlan['archivedFrom'],
    }) as StudyPlan
  })

  const moves = groupBy(get('rescheduled_activities'), 'task_id')
  out.planTasks = get('scheduled_tasks').sort(byPos).map((r) => {
    const mv = moves.get(str(r.id)!)
    return compact({
      id: str(r.id)!, planId: str(r.plan_id), versionId: str(r.version_id), itemKey: str(r.item_key), title: str(r.title)!, detail: str(r.detail), subjectId: str(r.subject_id), topicId: str(r.topic_id), resourceId: str(r.resource_id),
      kind: str(r.kind) as PlanTask['kind'], date: str(r.task_date)!, originalDate: str(r.original_date)!, moves: mv?.length ? mv.sort(bySeq).map((m) => compact({ from: str(m.from_date)!, to: str(m.to_date)!, at: str(m.moved_at) ?? '', why: str(m.reason) })) : undefined,
      estimateMin: num(r.estimate_min)!, doneMin: num(r.done_min) ?? 0, status: str(r.status) as PlanTask['status'], completedAt: str(r.completed_at), part: r.part as PlanTask['part'], scale: num(r.scale),
      pinned: bool(r.pinned), manual: bool(r.manual), partial: r.partial as PlanTask['partial'], notes: str(r.notes), createdAt: str(r.created_at) ?? '', doneElsewhere: bool(r.done_elsewhere),
    }) as PlanTask
  })

  out.sessions = get('study_sessions').sort(byPos).map((r) => compact({
    id: str(r.id)!, planId: str(r.plan_id), taskId: str(r.task_id), subjectId: str(r.subject_id), topicId: str(r.topic_id), label: str(r.label), date: str(r.session_date)!, start: str(r.started_at), end: str(r.ended_at),
    minutes: num(r.minutes) ?? 0, source: str(r.source) as StudySession['source'], note: str(r.note), createdAt: str(r.created_at) ?? '',
  }) as StudySession)

  const tr = get('active_timers')[0]
  out.timer = tr ? compact({ id: str(tr.timer_id)!, planId: str(tr.plan_id), taskId: str(tr.task_id), subjectId: str(tr.subject_id), topicId: str(tr.topic_id), label: str(tr.label) ?? '', startedAt: str(tr.started_at) ?? '', accumulatedMs: num(tr.accumulated_ms) ?? 0 }) as ActiveTimer : null
  if (out.timer) out.timer.runningSince = num(tr.running_since_ms) ?? null

  const sugg = groupBy(get('calibration_suggestions'), 'review_id')
  out.reviews = get('weekly_reviews').sort(byPos).map((r) => ({
    id: str(r.id)!, planId: str(r.plan_id)!, weekStart: str(r.week_start)!, weekEnd: str(r.week_end)!, createdAt: str(r.created_at) ?? '', stats: r.stats as WeeklyReview['stats'], findings: (r.findings as string[]) ?? [],
    suggestions: (sugg.get(str(r.id)!) ?? []).sort(byPos).map((s) => ({ id: str(s.id)!, kind: str(s.kind) as ReviewSuggestion['kind'], text: str(s.body) ?? '', data: (s.data as Record<string, unknown>) ?? {}, status: str(s.status) as ReviewSuggestion['status'] })),
  }))
  out.missed = get('missed_day_records').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map((r) => ({
    id: str(r.id)!, planId: str(r.plan_id)!, dates: (r.missed_dates as string[]) ?? [], tasks: num(r.tasks) ?? 0, minutes: num(r.minutes) ?? 0, resolution: str(r.resolution) as MissedDayRecord['resolution'], at: str(r.created_at) ?? '',
  }))
  out.activity = get('completion_history').sort((a, b) => String(a.happened_at).localeCompare(String(b.happened_at)) || (a.tie as number) - (b.tie as number))
    .map((r) => compact({ at: str(r.happened_at)!, type: str(r.type) as ActivityEvent['type'], subjectId: str(r.subject_id), ref: str(r.ref), ok: bool(r.ok) }) as ActivityEvent)
  const settings = get('user_settings')[0]
  if (settings?.prefs) out.prefs = settings.prefs as AppData['prefs']
  const cp = get('course_plan')[0]
  out.coursePlan = cp?.state ? (cp.state as AppData['coursePlan']) : null
  return out
}
