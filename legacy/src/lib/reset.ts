/**
 * What each reset clears. The site's own content (courses, syllabi, book questions, the playlists the owner sent) is never
 * on the list: a reset only ever clears what you did or added.
 */
import type { AppData, ID, Question, Resource } from '../types/models'
import { LECTURE_PLAYLISTS } from '../data/lectures'

export type ResetItem = 'lectures' | 'topics' | 'answers' | 'hours' | 'dates' | 'notes' | 'added' | 'settings'
export type ResetChoice = 'start-over' | 'new-term' | 'delete-all'

/** In the order the window lists them. `perSubject` items can be cleared for one subject only. */
export const ITEMS: { id: ResetItem; label: string; hint?: string; perSubject?: boolean }[] = [
  { id: 'lectures', label: 'Lecture ticks', hint: 'With homework ticks and your place in each lecture', perSubject: true },
  { id: 'topics', label: 'Topic ticks', perSubject: true },
  { id: 'answers', label: 'Answers to questions', perSubject: true },
  { id: 'hours', label: 'Study hours', hint: 'With your streak, mock test results and weekly reviews' },
  { id: 'dates', label: 'Exam dates and plans', hint: 'With marks, study plans and days you changed' },
  { id: 'notes', label: 'Notes and bookmarks', hint: 'With your recall questions' },
  { id: 'added', label: 'Things you added', hint: 'Playlists, files, questions, subjects and syllabus changes' },
  { id: 'settings', label: 'Course settings', hint: 'Chosen courses, daily hours and speeds' },
]

const DONE: ResetItem[] = ['lectures', 'topics', 'answers']
export const RESETS: Record<ResetChoice, { label: string; hint: string; items: ResetItem[] }> = {
  'start-over': { label: 'Start over', hint: 'Study the same courses again from the first lecture', items: DONE },
  'new-term': { label: 'New term', hint: 'Also clears study hours, exam dates and plans', items: [...DONE, 'hours', 'dates'] },
  'delete-all': { label: 'Delete all my data', hint: 'Also clears your notes, everything you added and your course settings', items: ITEMS.map((i) => i.id) },
}

export type Counts = Record<ResetItem, number>

const isBook = (q: Pick<Question, 'id'>) => q.id.startsWith('bk-')
export const isBuiltinPlaylist = (id: ID) => LECTURE_PLAYLISTS.some((p) => p.id === id)
const len = (x: unknown) => (Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0)
type Plan = Record<string, any>

/** How much of each there is now (`hours` in minutes). `lists` are the Classroom's playlists, which know every lecture tick. */
export function countData(d: AppData, lists: Resource[], subject?: string): Counts {
  const plan = (d.coursePlan ?? {}) as Plan
  const mine = (id?: string) => !subject || id === subject
  const topics = topicsOf(d, subject)
  const subjectOf = new Map(d.questions.map((q) => [q.id, q.subjectId]))
  return {
    lectures: lists.filter((r) => mine(r.subjectId)).reduce((n, r) => n + (r.videos ?? []).filter((v) => v.done).length, 0),
    topics: Object.entries(d.progress).filter(([id, p]) => p.status === 'completed' && (!topics || topics.has(id))).length,
    answers: new Set(d.attempts.filter((a) => mine(subjectOf.get(a.questionId))).map((a) => a.questionId)).size,
    hours: d.sessions.reduce((n, s) => n + s.minutes, 0),
    dates: len(d.prefs.assessments) + d.plans.length + ((plan.engLibrary ?? []) as Plan[]).filter((c) => c.examDate).length,
    notes: len(d.notes) + d.bookmarks.length + Object.values(d.classroom).reduce((n, l) => n + l.notes.length + l.bookmarks.length + l.checkpoints.length, 0) + len(plan.engDayNotes) + len(plan.bookmarks),
    added: d.resources.filter((r) => !isBuiltinPlaylist(r.id)).length + d.questions.filter((q) => !isBook(q)).length + d.subjects.filter((s) => !s.builtin).length,
    settings: ((plan.engLibrary ?? []) as Plan[]).filter((c) => c.active).length,
  }
}

function topicsOf(d: AppData, subject?: string): Set<string> | undefined {
  return subject ? new Set((d.syllabi[subject]?.units ?? []).flatMap((u) => u.topics.map((t) => t.id))) : undefined
}

const omit = <T extends object>(o: T, keys: (keyof T)[]): T => {
  const next = { ...o }
  keys.forEach((k) => delete next[k])
  return next
}
const keep = <T>(o: Record<string, T>, f: (key: string, v: T) => boolean): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k, v]) => f(k, v)))

export interface ResetOptions {
  items: readonly ResetItem[]
  /** Only this subject's lectures, topics and answers. Other items are then left alone. */
  subject?: string
  today: string
  /** The planner's own part (it is loaded on demand). */
  resetPlan: (plan: Plan, items: readonly ResetItem[], subject: string | undefined, today: string) => Plan
  /** The site's own questions and syllabi as first added, for when your changes to them go too. */
  fresh: () => Pick<AppData, 'questions' | 'syllabi' | 'topicMeta'>
}

/** The data after a reset. Nothing is saved here. */
export function applyReset(d: AppData, { items, subject, today, resetPlan, fresh }: ResetOptions): AppData {
  const on = (i: ResetItem) => items.includes(i) && (!subject || !!ITEMS.find((x) => x.id === i)?.perSubject)
  const mine = (id?: string) => !subject || id === subject
  let next: AppData = { ...d }

  if (on('lectures')) {
    // Hours logged by a tick follow that tick, so they are first made ordinary study time.
    const course = (id: string) => d.sessions.find((s) => s.id === id)?.subjectId
    next.sessions = next.sessions.map((s) => (s.id.startsWith('cp:') && mine(course(s.id)) ? { ...s, id: `log:${s.id.slice(3)}` } : s))
    const cleared = new Set(next.resources.filter((r) => mine(r.subjectId)).map((r) => r.id))
    next.resources = next.resources.map((r) => (cleared.has(r.id) && r.videos?.some((v) => v.done)
      ? { ...r, status: 'not-started' as const, videos: r.videos.map((v) => (v.done ? omit({ ...v, done: false }, ['doneAt' as keyof typeof v]) : v)) } : r))
    const plan = (d.coursePlan ?? {}) as Plan
    const planCourses = new Set(((plan.engLibrary ?? []) as Plan[]).filter((c) => mine(COURSE_SUBJECT(c.id))).map((c) => `plan:${c.id}`))
    next.classroom = Object.fromEntries(Object.entries(next.classroom).flatMap(([k, l]) => {
      if (subject && !cleared.has(l.resourceId) && !planCourses.has(l.resourceId)) return [[k, l]]
      // The notes made in it stay; an entry that only held your place goes.
      return l.notes.length || l.bookmarks.length || l.checkpoints.length ? [[k, { ...l, posSec: 0 }]] : []
    }))
    next.itemProgress = keep(next.itemProgress, (k) => k.startsWith('topic:') || (!!subject && ![...cleared].some((id) => k.includes(id))))
  }
  if (on('topics')) {
    const topics = topicsOf(d, subject)
    next.progress = topics ? keep(next.progress, (id) => !topics.has(id)) : {}
    next.itemProgress = keep(next.itemProgress, (k) => !k.startsWith('topic:') || (!!topics && !topics.has(k.slice(6))))
  }
  if (on('answers')) {
    const subjectOf = new Map(d.questions.map((q) => [q.id, q.subjectId]))
    next.attempts = subject ? next.attempts.filter((a) => subjectOf.get(a.questionId) !== subject) : []
  }
  if (on('hours')) {
    next = { ...next, sessions: [], activity: [], missed: [], reviews: [], calibration: {}, timer: null, prefs: omit(next.prefs, ['mocks', 'timerRound']) }
  }
  if (on('dates')) {
    next = { ...next, plans: [], planTasks: [], prefs: omit(next.prefs, ['assessments', 'examPlans']) }
  }
  if (on('notes')) {
    next = { ...next, notes: {}, bookmarks: [], classroom: keep(Object.fromEntries(Object.entries(next.classroom).map(([k, l]) => [k, { ...l, notes: [], bookmarks: [], checkpoints: [] }])), (_, l) => l.posSec > 0) }
  }
  if (on('added')) {
    next = {
      ...next, subjects: next.subjects.filter((s) => s.builtin), content: {}, ...fresh(),
      resources: next.resources.filter((r) => isBuiltinPlaylist(r.id)),
    }
    const left = new Set(next.questions.map((q) => q.id))
    next.attempts = next.attempts.filter((a) => left.has(a.questionId))
  }
  if (on('settings')) next.prefs = omit(next.prefs, ['classroomSpeed', 'timerChoice', 'bookQuestionMin'])
  if (next.coursePlan) next.coursePlan = resetPlan(next.coursePlan as Plan, items.filter(on), subject, today)
  return next
}

/** Which subject a planner course belongs to (the planner's own rule, without loading the planner). */
export const COURSE_SUBJECT = (id: string): string | undefined =>
  id.startsWith('se') ? 'se' : id.startsWith('cn_') ? 'cn' : id.startsWith('os_') ? 'os' : id.startsWith('adc') ? 'adc' : /^(ab_|striver)/.test(id) ? 'daa' : undefined
