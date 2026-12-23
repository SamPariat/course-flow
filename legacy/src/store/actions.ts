import { forgetFile } from '../lib/ownFiles'
import type { Assessment } from '../types/models'
import { assessmentProblem, type AssessmentInput } from '../lib/assessments'
import type {
  LectureNote, LectureState,
  ActivityEvent, ActivityType, AppData, Attempt, AttemptResult, Bookmark, BookmarkKind, Difficulty, ID, ItemStatus, PlaylistVideo, Preferences, Priority,
  Question, Resource, SubjectDef, SubjectId, Subtopic, Syllabus, SyllabusSourceInfo, Topic, TopicContent, TopicMeta, TopicProgress,
  TopicStatus, Unit,
} from '../types/models'
import { withBookText } from '../lib/bookQuestions'
import { TOPIC_ROUNDS } from '../lib/review'
import { gradeMock, mockRecord, type MockRun } from '../lib/mock'
import { getState, getStoreStatus, normalise, replaceAll, saveNow, SCHEMA_VERSION, setSlice, SLICES } from './store'
import { migrateFromV1 } from './migrate'
import { uid } from '../lib/id'
import { nowIso } from '../lib/dates'
import { buildIndex } from '../lib/derive'
import { lastAttemptByQuestion } from '../lib/questions'
import { reconcileTasks, reopenTasks, sectionKeysOf } from './linkSync'
import { defaultTopicEstimate, parseKey, playlistTotals, resKey, topicEstimate, topicKey, vidKey, planningItems } from '../lib/workload'
import { nextSlot } from '../data/subjects'

const MAX_ACTIVITY = 5000

/* ----------------------------------------------------------------- activity */

export function logActivity(type: ActivityType, extra: Omit<ActivityEvent, 'type' | 'at'> = {}): void {
  setSlice('activity', (a) => {
    const next = [...a, { at: nowIso(), type, ...extra }]
    return next.length > MAX_ACTIVITY ? next.slice(next.length - MAX_ACTIVITY) : next
  })
}

export function subjectOfTopic(topicId: ID): SubjectId | undefined {
  return buildIndex(getState().syllabi).byTopic.get(topicId)?.subjectId
}

/* ----------------------------------------------------------------- subjects */

export function createSubject(name: string, short: string): SubjectId {
  const list = getState().subjects
  let base = short.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'subject'
  if (list.some((s) => s.id === base)) base = `${base}-${uid().slice(0, 4)}`
  const rec: SubjectDef = { id: base, name: name.trim(), short: short.trim(), slot: nextSlot(list), order: list.length ? Math.max(...list.map((s) => s.order)) + 1 : 0, createdAt: nowIso() }
  setSlice('subjects', (l) => [...l, rec])
  return rec.id
}

export function updateSubject(id: SubjectId, patch: Partial<Pick<SubjectDef, 'name' | 'short' | 'slot'>>): void {
  setSlice('subjects', (l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)))
}

export function moveSubject(id: SubjectId, dir: -1 | 1): void {
  setSlice('subjects', (l) => {
    const sorted = [...l].sort((a, b) => a.order - b.order)
    const i = sorted.findIndex((s) => s.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= sorted.length) return l
    ;[sorted[i], sorted[j]] = [sorted[j], sorted[i]]
    return sorted.map((s, k) => ({ ...s, order: k }))
  })
}

/** What deleting a subject would remove, for the confirmation. */
export function subjectFootprint(id: SubjectId): { topics: number; resources: number; questions: number; plans: number } {
  const s = getState()
  const topics = buildIndex(s.syllabi).bySubject.get(id)?.length ?? 0
  return {
    topics,
    resources: s.resources.filter((r) => r.subjectId === id).length,
    questions: s.questions.filter((q) => q.subjectId === id).length,
    plans: s.plans.filter((p) => p.scope.subjects[id] !== undefined || Object.keys(p.scope.books ?? {}).some((b) => b.startsWith(`${id}-`))).length,
  }
}

/** Removes a subject with its syllabus, topic details, resources and questions. Plans keep their history. */
export function deleteSubject(id: SubjectId): void {
  const s = getState()
  const topicIds = new Set((buildIndex(s.syllabi).bySubject.get(id) ?? []).map((e) => e.topic.id))
  const resIds = new Set(s.resources.filter((r) => r.subjectId === id).map((r) => r.id))
  const qIds = new Set(s.questions.filter((q) => q.subjectId === id).map((q) => q.id))
  setSlice('subjects', (l) => l.filter((x) => x.id !== id))
  setSlice('syllabi', (all) => {
    const next = { ...all }
    delete next[id]
    return next
  })
  setSlice('topicMeta', (m) => Object.fromEntries(Object.entries(m).filter(([k]) => !topicIds.has(k))))
  setSlice('resources', (l) => l.filter((r) => r.subjectId !== id))
  setSlice('prefs', (p) => ({
    ...p,
    ...(p.assessments ? { assessments: Object.fromEntries(Object.entries(p.assessments).filter(([, a]) => a.subjectId !== id)) } : {}),
    ...(p.examPlans ? { examPlans: Object.fromEntries(Object.entries(p.examPlans).filter(([k]) => k !== id)) } : {}),
  }))
  setSlice('questions', (l) => l.filter((q) => q.subjectId !== id))
  setSlice('attempts', (l) => l.filter((a) => !qIds.has(a.questionId)))
  setSlice('bookmarks', (b) => b.filter((x) => !(topicIds.has(x.id) || resIds.has(x.id) || qIds.has(x.id))))
  // Unfinished scheduled work for it goes; finished work stays as history.
  setSlice('planTasks', (l) => l.filter((t) => !(t.subjectId === id && (t.status === 'pending' || t.status === 'partial') && t.doneMin === 0)))
  setSlice('plans', (l) =>
    l.map((p) => {
      const books = Object.entries(p.scope.books ?? {})
      if (p.scope.subjects[id] === undefined && !books.some(([b]) => b.startsWith(`${id}-`))) return p
      const subjects = { ...p.scope.subjects }
      delete subjects[id]
      return { ...p, scope: { ...p.scope, subjects, ...(p.scope.books ? { books: Object.fromEntries(books.filter(([b]) => !b.startsWith(`${id}-`))) } : {}) } }
    }),
  )
}

/* ------------------------------------------------------ marks and assignments */

/** Adds or changes a piece of assessed work. Returns its id, or what is wrong with it. */
export function saveAssessment(input: AssessmentInput): { id?: ID; error?: string } {
  const error = assessmentProblem(input)
  if (error) return { error }
  const id = input.id ?? uid('as-')
  const { marks, outOf, done, subjectId, kind, title, date } = input
  const entry: Assessment = { id, subjectId, kind, title: title.trim(), date, ...(marks !== undefined ? { marks } : {}), ...(outOf !== undefined ? { outOf } : {}), ...(done ? { done } : {}) }
  setSlice('prefs', (p) => ({ ...p, assessments: { ...p.assessments, [id]: entry } }))
  return { id }
}

export function removeAssessment(id: ID): void {
  setSlice('prefs', (p) => ({ ...p, assessments: Object.fromEntries(Object.entries(p.assessments ?? {}).filter(([k]) => k !== id)) }))
}

export function saveExamPlan(subjectId: SubjectId, plan: { date: string; hours: number; marks: Record<ID, number> }): void {
  setSlice('prefs', (p) => ({ ...p, examPlans: { ...p.examPlans, [subjectId]: plan } }))
}

/* ----------------------------------------------------------------- syllabus */

/** Stores a reading estimate for each topic that has none, so every topic carries its own value. */
export const FIRST_ESTIMATE = 'Default estimate: 30 min a topic plus 10 min per subtopic'

/** First estimates for the topics that have none. */
export function firstEstimates(units: Unit[], meta: Record<ID, TopicMeta>, why: string): Record<ID, TopicMeta> {
  const add: Record<ID, TopicMeta> = {}
  const at = nowIso()
  for (const u of units) for (const t of u.topics) {
    if (!meta[t.id]?.estimates?.length) add[t.id] = { ...(meta[t.id] ?? {}), estimates: [{ min: defaultTopicEstimate(t), at, why }] }
  }
  return add
}

function ensureEstimates(units: Unit[], why: string): void {
  const add = firstEstimates(units, getState().topicMeta, why)
  if (Object.keys(add).length) setSlice('topicMeta', (m) => ({ ...m, ...add }))
}

export function importSyllabus(subjectId: SubjectId, units: Unit[], source: SyllabusSourceInfo, meta?: Syllabus['meta']): void {
  setSlice('syllabi', (s) => ({
    ...s,
    [subjectId]: { subjectId, units, source, meta, updatedAt: nowIso(), editedAfterImport: false },
  }))
  ensureEstimates(units, FIRST_ESTIMATE)
  logActivity('syllabus-imported', { subjectId })
}

export function removeSyllabus(subjectId: SubjectId): void {
  setSlice('syllabi', (s) => {
    const next = { ...s }
    delete next[subjectId]
    return next
  })
}

function editSyllabus(subjectId: SubjectId, fn: (units: Unit[]) => Unit[]): void {
  setSlice('syllabi', (s) => {
    const cur: Syllabus = s[subjectId] ?? { subjectId, units: [], updatedAt: nowIso(), source: { kind: 'manual', label: 'Entered by hand', importedAt: nowIso() } }
    return { ...s, [subjectId]: { ...cur, units: fn(cur.units), updatedAt: nowIso(), editedAfterImport: cur.source?.kind !== 'manual' } }
  })
}

function move<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length || from === to) return arr
  const next = [...arr]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}

export const syllabusEdit = {
  addUnit(subjectId: SubjectId, label: string, title: string): ID {
    const id = uid('u-')
    editSyllabus(subjectId, (u) => [...u, { id, label, title, topics: [], origin: 'manual' }])
    return id
  },
  updateUnit(subjectId: SubjectId, unitId: ID, patch: Partial<Pick<Unit, 'label' | 'title' | 'hours'>>): void {
    editSyllabus(subjectId, (units) => units.map((u) => (u.id === unitId ? { ...u, ...patch } : u)))
  },
  deleteUnit(subjectId: SubjectId, unitId: ID): void {
    editSyllabus(subjectId, (units) => units.filter((u) => u.id !== unitId))
  },
  moveUnit(subjectId: SubjectId, unitId: ID, dir: -1 | 1): void {
    editSyllabus(subjectId, (units) => {
      const i = units.findIndex((u) => u.id === unitId)
      return move(units, i, i + dir)
    })
  },
  addTopic(subjectId: SubjectId, unitId: ID, title: string, group?: string): ID {
    const id = uid('t-')
    editSyllabus(subjectId, (units) =>
      units.map((u) => (u.id === unitId ? { ...u, topics: [...u.topics, { id, title, group: group || undefined, subtopics: [], origin: 'manual' as const }] } : u)),
    )
    setSlice('topicMeta', (m) => ({ ...m, [id]: { estimates: [{ min: defaultTopicEstimate({ subtopics: [] }), at: nowIso(), why: 'Default estimate: 30 min a topic plus 10 min per subtopic' }] } }))
    return id
  },
  updateTopic(subjectId: SubjectId, topicId: ID, patch: Partial<Pick<Topic, 'title' | 'number' | 'group'>>): void {
    editSyllabus(subjectId, (units) =>
      units.map((u) => ({ ...u, topics: u.topics.map((t) => (t.id === topicId ? { ...t, ...patch } : t)) })),
    )
  },
  deleteTopic(subjectId: SubjectId, topicId: ID): void {
    editSyllabus(subjectId, (units) => units.map((u) => ({ ...u, topics: u.topics.filter((t) => t.id !== topicId) })))
    // Other topics stop depending on it.
    setSlice('topicMeta', (m) => {
      const next: Record<ID, TopicMeta> = {}
      for (const [k, v] of Object.entries(m)) {
        if (k === topicId) continue
        next[k] = v.dependsOn?.includes(topicId) ? { ...v, dependsOn: v.dependsOn.filter((d) => d !== topicId) } : v
      }
      return next
    })
  },
  moveTopic(subjectId: SubjectId, unitId: ID, topicId: ID, dir: -1 | 1): void {
    editSyllabus(subjectId, (units) =>
      units.map((u) => {
        if (u.id !== unitId) return u
        const i = u.topics.findIndex((t) => t.id === topicId)
        return { ...u, topics: move(u.topics, i, i + dir) }
      }),
    )
  },
  /** Move a topic to another unit (keeps its id, so progress and content stay attached). */
  moveTopicToUnit(subjectId: SubjectId, topicId: ID, targetUnitId: ID): void {
    editSyllabus(subjectId, (units) => {
      let found: Topic | undefined
      const stripped = units.map((u) => {
        const t = u.topics.find((x) => x.id === topicId)
        if (t) found = t
        return { ...u, topics: u.topics.filter((x) => x.id !== topicId) }
      })
      if (!found) return units
      return stripped.map((u) => (u.id === targetUnitId ? { ...u, topics: [...u.topics, found!] } : u))
    })
  },
  addSubtopic(subjectId: SubjectId, topicId: ID, title: string): void {
    const st: Subtopic = { id: uid('s-'), title, origin: 'manual' }
    editSyllabus(subjectId, (units) =>
      units.map((u) => ({ ...u, topics: u.topics.map((t) => (t.id === topicId ? { ...t, subtopics: [...t.subtopics, st] } : t)) })),
    )
  },
  updateSubtopic(subjectId: SubjectId, topicId: ID, subId: ID, title: string): void {
    editSyllabus(subjectId, (units) =>
      units.map((u) => ({
        ...u,
        topics: u.topics.map((t) => (t.id === topicId ? { ...t, subtopics: t.subtopics.map((s) => (s.id === subId ? { ...s, title } : s)) } : t)),
      })),
    )
  },
  deleteSubtopic(subjectId: SubjectId, topicId: ID, subId: ID): void {
    editSyllabus(subjectId, (units) =>
      units.map((u) => ({ ...u, topics: u.topics.map((t) => (t.id === topicId ? { ...t, subtopics: t.subtopics.filter((s) => s.id !== subId) } : t)) })),
    )
  },
  moveSubtopic(subjectId: SubjectId, topicId: ID, subId: ID, dir: -1 | 1): void {
    editSyllabus(subjectId, (units) =>
      units.map((u) => ({
        ...u,
        topics: u.topics.map((t) => {
          if (t.id !== topicId) return t
          const i = t.subtopics.findIndex((s) => s.id === subId)
          return { ...t, subtopics: move(t.subtopics, i, i + dir) }
        }),
      })),
    )
  },
}

/* ------------------------------------------------------ topic details, estimates */

export function setTopicDetails(topicId: ID, patch: { description?: string; priority?: Priority; difficulty?: Difficulty | undefined; dependsOn?: ID[] }): void {
  setSlice('topicMeta', (m) => {
    const cur = m[topicId] ?? { estimates: [] }
    const next: TopicMeta = { ...cur, ...patch }
    if (patch.dependsOn) next.dependsOn = [...new Set(patch.dependsOn.filter((d) => d !== topicId))]
    if (patch.description !== undefined && !patch.description.trim()) delete next.description
    return { ...m, [topicId]: next }
  })
}

/** Records a new reading estimate. Earlier values (and the original) stay in the history. */
export function setTopicEstimate(topicId: ID, min: number, why = 'Changed by hand'): void {
  const t = buildIndex(getState().syllabi).byTopic.get(topicId)?.topic
  setSlice('topicMeta', (m) => {
    const cur = m[topicId] ?? { estimates: [] }
    const current = t ? topicEstimate(cur, t) : undefined
    if (current === min && cur.estimates.length) return m
    const estimates = cur.estimates.length || !t ? cur.estimates : [{ min: defaultTopicEstimate(t), at: nowIso(), why: 'Default estimate' }]
    return { ...m, [topicId]: { ...cur, estimates: [...estimates, { min: Math.max(0, Math.round(min)), at: nowIso(), why }] } }
  })
}

/** Would adding these prerequisites create a loop (a topic that, through others, depends on itself)? */
export function dependencyLoop(topicId: ID, dependsOn: ID[]): boolean {
  const meta = getState().topicMeta
  const seen = new Set<ID>()
  const stack = [...dependsOn]
  while (stack.length) {
    const id = stack.pop()!
    if (id === topicId) return true
    if (seen.has(id)) continue
    seen.add(id)
    stack.push(...(meta[id]?.dependsOn ?? []))
  }
  return false
}

/* ----------------------------------------------------------------- progress */

function patchProgress(topicId: ID, fn: (p: TopicProgress) => TopicProgress): void {
  setSlice('progress', (all) => ({ ...all, [topicId]: fn(all[topicId] ?? { status: 'not-started' }) }))
}

export function setTopicStatus(topicId: ID, status: TopicStatus): void {
  const was = getState().progress[topicId]?.status
  patchProgress(topicId, (p) => ({ ...p, status, completedAt: status === 'completed' ? nowIso() : undefined }))
  if (status === 'completed' && was !== 'completed') logActivity('topic-completed', { subjectId: subjectOfTopic(topicId), ref: topicId })
  if (status === 'not-started') clearItemProgress(topicKey(topicId))
  // The planner follows: completed ticks off the topic's open sessions; set back, its finished sessions reopen.
  if (status === 'completed') reconcileTasks()
  else if (was === 'completed') {
    clearItemProgress(topicKey(topicId))
    reopenTasks([topicKey(topicId)])
  }
}

export function markOpened(topicId: ID): void {
  const prev = getState().progress[topicId]?.lastOpened
  // Count an "opened" event at most once per hour per topic, so the activity chart reflects study, not clicks.
  const fresh = !prev || Date.now() - new Date(prev).getTime() > 3600_000
  patchProgress(topicId, (p) => ({ ...p, lastOpened: nowIso() }))
  if (fresh) logActivity('topic-opened', { subjectId: subjectOfTopic(topicId), ref: topicId })
}

export function setRevisionFlag(topicId: ID, on: boolean): void {
  patchProgress(topicId, (p) => ({ ...p, revision: on }))
}

export function markRevised(topicId: ID): void {
  patchProgress(topicId, (p) => ({ ...p, revision: false, revisions: [...(p.revisions ?? []), nowIso()] }))
  logActivity('topic-revised', { subjectId: subjectOfTopic(topicId), ref: topicId })
}

/** One round of a topic's dated review. It stays in review until it has been revised enough times. */
export function reviewTopic(topicId: ID): void {
  patchProgress(topicId, (p) => {
    const revisions = [...(p.revisions ?? []), nowIso()]
    return { ...p, revisions, revision: revisions.length < TOPIC_ROUNDS }
  })
  logActivity('topic-revised', { subjectId: subjectOfTopic(topicId), ref: topicId })
}

/** Saves a finished mock test once: its result, and the answered questions into your history. */
export function saveMockResult(run: MockRun): void {
  const s = getState()
  if (s.prefs.mocks?.[run.id]) return
  const record = mockRecord(run, s.questions)
  for (const m of gradeMock(run, s.questions)) {
    if (m.result === 'correct' || m.result === 'incorrect') recordAttempt({ questionId: m.q.id, response: m.q.type === 'mcq' ? (m.q.options?.[Number(m.answer)] ?? '') : m.answer, result: m.result, mode: 'practice' })
  }
  setSlice('prefs', (p) => {
    const newest = [...Object.values(p.mocks ?? {}), record].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50)
    return { ...p, mocks: Object.fromEntries(newest.map((r) => [r.id, r])) }
  })
}

/* ----------------------------------------------- completed workload (global) */

function clearItemProgress(key: string): void {
  setSlice('itemProgress', (m) => {
    if (!m[key]) return m
    const next = { ...m }
    delete next[key]
    return next
  })
}

/** The own estimate of a workload item (a topic's reading, a resource, a video), in minutes. */
export function itemEstimate(key: string): number {
  const s = getState()
  const k = parseKey(key)
  if (k.type === 'topic' && k.id) {
    const t = buildIndex(s.syllabi).byTopic.get(k.id)?.topic
    return t ? topicEstimate(s.topicMeta[k.id], t) : 0
  }
  if (k.type === 'bq') return planningItems(s).find((i) => i.key === key)?.estimateMin ?? 0
  const r = k.id ? s.resources.find((x) => x.id === k.id) : undefined
  if (!r) return 0
  if (k.type === 'vid') return Math.round((r.videos?.find((v) => v.id === k.videoId)?.sec ?? 0) / 60)
  return r.durationMin ?? 0
}

/**
 * Adds (or, negative, removes) completed minutes of a workload item's estimate, from a plan task or by hand.
 * When the estimate is fully covered the item is marked completed (topic, resource or video); dropping below un-marks it.
 */
export function addItemProgress(key: string, deltaMin: number): void {
  if (!deltaMin || key.startsWith('rev:')) return
  const est = itemEstimate(key)
  const prev = getState().itemProgress[key]?.doneMin ?? 0
  const next = Math.max(0, prev + deltaMin)
  setSlice('itemProgress', (m) => ({ ...m, [key]: { doneMin: next, updatedAt: nowIso() } }))
  if (est <= 0) return
  const full = next >= est - 0.5
  const k = parseKey(key)
  if (k.type === 'topic' && k.id) {
    const st = getState().progress[k.id]?.status ?? 'not-started'
    if (full && st !== 'completed') setTopicStatus(k.id, 'completed')
    else if (!full && st === 'completed') patchProgress(k.id, (p) => ({ ...p, status: next > 0 ? 'in-progress' : 'not-started', completedAt: undefined }))
    else if (!full && next > 0 && st === 'not-started') patchProgress(k.id, (p) => ({ ...p, status: 'in-progress' }))
  } else if (k.type === 'res' && k.id) {
    const r = getState().resources.find((x) => x.id === k.id)
    if (r) {
      const status: ItemStatus = full ? 'completed' : next > 0 ? 'in-progress' : 'not-started'
      if (status !== r.status) patchResource(r.id, { status, completedAt: full ? nowIso() : undefined })
    }
  } else if (k.type === 'vid' && k.id && k.videoId) {
    const r = getState().resources.find((x) => x.id === k.id)
    const v = r?.videos?.find((x) => x.id === k.videoId)
    if (r && v && v.done !== full) updateVideo(r.id, v.id, { done: full, doneAt: full ? nowIso() : undefined })
  } else if (k.type === 'bq') {
    // A planned book section finished in the planner ticks its questions; reopened, the ticks it added are cleared.
    const ids = planningItems(getState()).find((i) => i.key === key)?.book?.questionIds ?? []
    if (full && deltaMin > 0) setQuestionsDone(ids, true)
    else if (!full && deltaMin < 0) setQuestionsDone(ids, false, { onlyTicks: true })
  }
}

/* ---------------------------------------------------------------- bookmarks */

export function isBookmarked(b: Bookmark[], kind: BookmarkKind, id: ID): boolean {
  return b.some((x) => x.kind === kind && x.id === id)
}

export function toggleBookmark(kind: BookmarkKind, id: ID): boolean {
  const on = !isBookmarked(getState().bookmarks, kind, id)
  setSlice('bookmarks', (b) => (on ? [...b, { kind, id, at: nowIso() }] : b.filter((x) => !(x.kind === kind && x.id === id))))
  return on
}

/* -------------------------------------------------------------------- notes */

export function saveNote(topicId: ID, text: string): void {
  const prev = getState().notes[topicId]
  if ((prev?.text ?? '') === text) return
  setSlice('notes', (n) => {
    const next = { ...n }
    if (text.trim()) next[topicId] = { text, updatedAt: nowIso() }
    else delete next[topicId]
    return next
  })
  // Notes save as you type: count one "note written" per topic per 30 minutes, not one per keystroke pause.
  const recent = [...getState().activity].reverse().find((a) => a.type === 'note-saved' && a.ref === topicId)
  if (text.trim() && (!recent || Date.now() - new Date(recent.at).getTime() > 30 * 60_000)) {
    logActivity('note-saved', { subjectId: subjectOfTopic(topicId), ref: topicId })
  }
}

/* ------------------------------------------------------------------ content */

export function emptyContent(topicId: ID): TopicContent {
  return { topicId, objectives: [], notes: '', definitions: [], equations: [], diagrams: [], examples: [], solved: [], related: [], updatedAt: nowIso() }
}

export function saveContent(c: TopicContent): void {
  setSlice('content', (all) => ({ ...all, [c.topicId]: { ...c, updatedAt: nowIso() } }))
  logActivity('content-saved', { subjectId: subjectOfTopic(c.topicId), ref: c.topicId })
}

/* ---------------------------------------------------------------- questions */

export function saveQuestion(q: Omit<Question, 'id' | 'createdAt' | 'updatedAt'> & { id?: ID }): ID {
  const id = q.id ?? uid('q-')
  setSlice('questions', (list) => {
    const existing = list.find((x) => x.id === id)
    const rec: Question = { ...q, id, createdAt: existing?.createdAt ?? nowIso(), updatedAt: nowIso() } as Question
    return existing ? list.map((x) => (x.id === id ? rec : x)) : [...list, rec]
  })
  return id
}

/** Your own copy of a book question (and your answer to it), typed in from the page. */
export function saveBookText(id: ID, { text, answer }: { text: string; answer: string }): void {
  setSlice('questions', (list) =>
    list.map((q) => (q.id === id && q.type === 'book' ? { ...q, statement: withBookText(q.statement, text), answer: answer.trim() || undefined, updatedAt: nowIso() } : q)),
  )
}

export function deleteQuestion(id: ID): void {
  setSlice('questions', (l) => l.filter((q) => q.id !== id))
  setSlice('attempts', (l) => l.filter((a) => a.questionId !== id))
  setSlice('bookmarks', (b) => b.filter((x) => !(x.kind === 'question' && x.id === id)))
}

/**
 * Adds many questions at once (questions from your books). Ones whose id is already in the bank are skipped.
 * The bank is saved straight away; if this browser's storage cannot hold the new size, nothing is added.
 */
export function addQuestions(list: Question[]): { added: number } | { error: string } {
  const before = getState().questions
  const have = new Set(before.map((q) => q.id))
  const fresh = list.filter((q) => !have.has(q.id) && (have.add(q.id), true))
  if (!fresh.length) return { added: 0 }
  setSlice('questions', (l) => [...l, ...fresh])
  saveNow()
  const err = getStoreStatus().error
  if (err) {
    setSlice('questions', () => before)
    saveNow()
    return { error: err }
  }
  return { added: fresh.length }
}

/** Deletes questions with their attempts and bookmarks (used to take a book's questions out again). */
export function deleteQuestions(ids: ID[]): number {
  const gone = new Set(ids)
  const n = getState().questions.filter((q) => gone.has(q.id)).length
  if (!n) return 0
  setSlice('questions', (l) => l.filter((q) => !gone.has(q.id)))
  setSlice('attempts', (l) => l.filter((a) => !gone.has(a.questionId)))
  setSlice('bookmarks', (b) => b.filter((x) => !(x.kind === 'question' && gone.has(x.id))))
  return n
}

export function recordAttempt(a: Omit<Attempt, 'id' | 'at'>): void {
  setSlice('attempts', (l) => [...l, { ...a, id: uid('a-'), at: nowIso() }])
  const q = getState().questions.find((x) => x.id === a.questionId)
  logActivity('question-attempted', { subjectId: q?.subjectId, ref: a.questionId, ok: a.result === 'correct' })
  reconcileTasks()
}

/**
 * Ticks questions as done, or clears the tick so they count as not done again. Each change is kept as an entry in the
 * question's history (never deleting answers); questions already in the wanted state are left alone.
 */
export function setQuestionsDone(ids: ID[], done: boolean, opts: { onlyTicks?: boolean } = {}): number {
  const last = lastAttemptByQuestion(getState().attempts)
  const at = nowIso()
  // onlyTicks: clear only ticks, leaving questions that were answered done.
  const change = ids.filter((id) => last.has(id) !== done && (done || !opts.onlyTicks || last.get(id)?.mode === 'mark'))
  if (!change.length) return 0
  setSlice('attempts', (l) => [...l, ...change.map((questionId) => ({ id: uid('a-'), questionId, at, response: '', result: (done ? 'correct' : 'incorrect') as AttemptResult, mode: (done ? 'mark' : 'unmark') as Attempt['mode'] }))])
  if (done) reconcileTasks()
  else reopenTasks(sectionKeysOf(change))
  return change.length
}

/* ---------------------------------------------------------------- resources */

export type ResourceInput = Omit<Resource, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { id?: ID; status?: ItemStatus }

export function saveResource(r: ResourceInput): ID {
  const id = r.id ?? uid('r-')
  setSlice('resources', (list) => {
    const existing = list.find((x) => x.id === id)
    let durationHistory = existing?.durationHistory
    if (existing && existing.durationMin !== r.durationMin && existing.durationMin !== undefined && r.durationMin !== undefined) {
      durationHistory = [...(durationHistory ?? [{ min: existing.durationMin, at: existing.createdAt, why: 'Original estimate' }]), { min: r.durationMin, at: nowIso(), why: 'Changed by hand' }]
    }
    const status = r.status ?? existing?.status ?? 'not-started'
    const rec: Resource = {
      ...existing, ...r, id, status, durationHistory,
      completedAt: status === 'completed' ? (existing?.completedAt ?? nowIso()) : undefined,
      createdAt: existing?.createdAt ?? nowIso(), updatedAt: nowIso(),
    } as Resource
    if (rec.type !== 'playlist') delete rec.videos
    else if (!rec.videos) rec.videos = []
    return existing ? list.map((x) => (x.id === id ? rec : x)) : [...list, rec]
  })
  return id
}

function patchResource(id: ID, patch: Partial<Resource>): void {
  setSlice('resources', (l) => l.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: nowIso() } : r)))
}

export function setResourceStatus(id: ID, status: ItemStatus): void {
  const was = getState().resources.find((r) => r.id === id)?.status
  patchResource(id, { status, completedAt: status === 'completed' ? nowIso() : undefined })
  if (status === 'not-started') clearItemProgress(resKey(id))
  if (status === 'completed') reconcileTasks()
  else if (was === 'completed') {
    clearItemProgress(resKey(id))
    reopenTasks([resKey(id)])
  }
}

/** Deletes a resource. Its unfinished scheduled sessions go too; finished ones stay as history. */
export function deleteResource(id: ID): void {
  void forgetFile(id)
  setSlice('resources', (l) => l.filter((r) => r.id !== id))
  setSlice('bookmarks', (b) => b.filter((x) => !(x.kind === 'resource' && x.id === id)))
  setSlice('planTasks', (l) => l.filter((t) => !(t.resourceId === id && t.doneMin === 0 && t.status !== 'done')))
  setSlice('itemProgress', (m) => Object.fromEntries(Object.entries(m).filter(([k]) => !(k === resKey(id) || k.startsWith(`vid:${id}:`)))))
  setSlice('classroom', (m) => Object.fromEntries(Object.entries(m).filter(([, l]) => l.resourceId !== id)))
}

/* ----------------------------------------------------------------- playlists */

function patchVideos(resId: ID, fn: (v: PlaylistVideo[]) => PlaylistVideo[]): void {
  setSlice('resources', (l) =>
    l.map((r) => {
      if (r.id !== resId) return r
      const videos = fn(r.videos ?? [])
      const t = playlistTotals({ videos })
      const status: ItemStatus = videos.length && t.doneCount === videos.length ? 'completed' : t.doneCount > 0 ? 'in-progress' : r.status === 'completed' ? 'not-started' : r.status
      return { ...r, videos, status, completedAt: status === 'completed' ? (r.completedAt ?? nowIso()) : undefined, updatedAt: nowIso() }
    }),
  )
}

export function addVideos(resId: ID, items: { title: string; sec?: number; url?: string }[]): void {
  patchVideos(resId, (v) => [...v, ...items.map((x) => ({ id: uid('v-'), title: x.title, sec: x.sec ?? 0, url: x.url, done: false }))])
}

export function updateVideo(resId: ID, videoId: ID, patch: Partial<Omit<PlaylistVideo, 'id'>>): void {
  patchVideos(resId, (v) => v.map((x) => (x.id === videoId ? { ...x, ...patch } : x)))
}

/** Ticks a video, and tells the Course Planner, so a lecture it also has reads the same everywhere. */
export function setVideoDone(resId: ID, videoId: ID, done: boolean): void {
  markVideo(resId, videoId, done)
  const video = getState().resources.find((r) => r.id === resId)?.videos?.find((v) => v.id === videoId)
  // loaded on demand: the planner is large and most pages never need it
  if (video && getState().coursePlan) void import('../courseplanner/CourseFlow').then((m) => m.saveVideoWatched(resId, video, done))
}

/** Ticks a video in its playlist only. */
export function markVideo(resId: ID, videoId: ID, done: boolean): void {
  updateVideo(resId, videoId, { done, doneAt: done ? nowIso() : undefined })
  if (!done) clearItemProgress(vidKey(resId, videoId))
  if (done) reconcileTasks()
  else reopenTasks([vidKey(resId, videoId)])
}

export function removeVideo(resId: ID, videoId: ID): void {
  patchVideos(resId, (v) => v.filter((x) => x.id !== videoId))
  setSlice('classroom', (m) => { const n = { ...m }; delete n[lectureKey(resId, videoId)]; return n })
  setSlice('planTasks', (l) => l.filter((t) => !(t.itemKey === vidKey(resId, videoId) && t.doneMin === 0 && t.status !== 'done')))
}

export function moveVideo(resId: ID, videoId: ID, dir: -1 | 1): void {
  patchVideos(resId, (v) => {
    const i = v.findIndex((x) => x.id === videoId)
    return move(v, i, i + dir)
  })
}

/* -------------------------------------------------------------------- prefs */

export function setPrefs(p: Partial<Preferences>): void {
  setSlice('prefs', (cur) => ({ ...cur, ...p }))
}

/* ------------------------------------------------------------ data management */

/** `app` keeps the original internal id, so backups made before the rename still restore. */
export interface Backup {
  app: 'studyhub'
  schema: number
  exportedAt: string
  data: AppData
}

export function exportBackup(): Backup {
  const s = getState()
  return { app: 'studyhub', schema: SCHEMA_VERSION, exportedAt: nowIso(), data: { ...s, timer: null } }
}

export interface BackupCheck {
  ok: true
  data: AppData
  schema: number
  exportedAt?: string
  counts: { subjects: number; topics: number; resources: number; plans: number; tasks: number; sessions: number; questions: number }
}

const ARRAY_SLICES = ['subjects', 'questions', 'attempts', 'resources', 'bookmarks', 'plans', 'planTasks', 'sessions', 'reviews', 'missed', 'activity'] as const
const OBJECT_SLICES = ['syllabi', 'topicMeta', 'content', 'notes', 'classroom', 'progress', 'itemProgress', 'calibration', 'prefs'] as const

/** Checks a backup before anything is replaced; older backups are migrated. */
export function checkBackup(raw: unknown): BackupCheck | { ok: false; error: string } {
  const b = raw as Partial<Backup>
  if (!b || typeof b !== 'object' || b.app !== 'studyhub' || typeof b.data !== 'object' || !b.data) return { ok: false, error: 'This file is not a CourseFlow backup.' }
  const schema = typeof b.schema === 'number' ? b.schema : 1
  if (schema > SCHEMA_VERSION) return { ok: false, error: 'This backup comes from a newer version of CourseFlow.' }
  const d = b.data as unknown as Record<string, unknown>
  for (const k of ARRAY_SLICES) if (d[k] !== undefined && !Array.isArray(d[k])) return { ok: false, error: `The backup's ${k} are damaged (expected a list).` }
  for (const k of OBJECT_SLICES) if (d[k] !== undefined && (typeof d[k] !== 'object' || Array.isArray(d[k]))) return { ok: false, error: `The backup's ${k} are damaged.` }
  const ids = new Set<string>()
  for (const p of (d.plans ?? []) as { id?: unknown }[]) {
    if (typeof p.id !== 'string' || ids.has(p.id)) return { ok: false, error: 'The backup has a study plan with a missing or repeated id.' }
    ids.add(p.id)
  }
  const data = normalise(schema < 2 ? migrateFromV1(d) : (d as Partial<AppData>))
  data.timer = null
  const topics = Object.values(data.syllabi).reduce((n, s) => n + s.units.reduce((m, u) => m + u.topics.length, 0), 0)
  return {
    ok: true, data, schema, exportedAt: b.exportedAt,
    counts: { subjects: data.subjects.length, topics, resources: data.resources.length, plans: data.plans.length, tasks: data.planTasks.length, sessions: data.sessions.length, questions: data.questions.length },
  }
}

/**
 * The whole data set after a backup is put in place. A backup made before the Course Planner moved into the store has no
 * plan in it, so the one that is here is kept; an old planner backup (`planOnly`) has nothing but the plan.
 */
export function restoredData(data: Partial<AppData>, planOnly = false): AppData {
  const now = getState()
  if (planOnly) return { ...now, coursePlan: data.coursePlan ?? null }
  return normalise(data.coursePlan != null ? data : { ...data, coursePlan: now.coursePlan })
}

export function restoreBackup(check: BackupCheck): void {
  replaceAll(restoredData(check.data))
}

export { SLICES }

/**
 * Makes several copies of one syllabus topic into the first: the furthest progress is kept, notes are joined, and everything
 * linked to a copy (study time, questions, lectures, bookmarks) follows. Returns its undo.
 */
export function mergeTopics(subjectId: SubjectId, keep: ID, extra: ID[]): () => void {
  const slices = ['syllabi', 'progress', 'notes', 'content', 'topicMeta', 'questions', 'resources', 'sessions', 'bookmarks'] as const
  const before = getState()
  const kept = Object.fromEntries(slices.map((k) => [k, before[k]]))
  const gone = new Set(extra)
  const to = <T extends { topicId?: ID }>(x: T): T => (x.topicId && gone.has(x.topicId) ? { ...x, topicId: keep } : x)
  setSlice('syllabi', (m) => ({ ...m, [subjectId]: { ...m[subjectId], units: m[subjectId].units.map((u) => {
    const subs = u.topics.filter((t) => gone.has(t.id)).flatMap((t) => t.subtopics)
    return { ...u, topics: u.topics.filter((t) => !gone.has(t.id)).map((t) => (t.id === keep ? { ...t, subtopics: [...t.subtopics, ...subs.filter((x) => !t.subtopics.some((y) => y.title === x.title))] } : t)) }
  }) } }))
  const without = <T,>(m: Record<ID, T>, join: (a: T | undefined, b: T) => T): Record<ID, T> => {
    const next = { ...m }
    for (const id of extra) if (next[id]) { next[keep] = join(next[keep], next[id]); delete next[id] }
    return next
  }
  const rank = { 'not-started': 0, 'in-progress': 1, completed: 2 }
  setSlice('progress', (m) => without(m, (a, b) => (a && rank[a.status] >= rank[b.status] ? a : { ...b, topicId: keep } as typeof b)))
  setSlice('notes', (m) => without(m, (a, b) => (a ? { ...a, text: [a.text, b.text].filter(Boolean).join('\n\n') } : { ...b, topicId: keep } as typeof b)))
  setSlice('content', (m) => without(m, (a, b) => a ?? { ...b, topicId: keep } as typeof b))
  setSlice('topicMeta', (m) => without(m, (a, b) => a ?? b))
  setSlice('questions', (l) => (l.some((q) => q.topicId && gone.has(q.topicId)) ? l.map(to) : l))
  setSlice('sessions', (l) => l.map(to))
  setSlice('resources', (l) => l.map((r) => (r.videos?.some((v) => v.topicIds?.some((t) => gone.has(t))) ? { ...r, videos: r.videos.map((v) => ({ ...v, topicIds: v.topicIds && [...new Set(v.topicIds.map((t) => (gone.has(t) ? keep : t)))] })) } : r)))
  setSlice('bookmarks', (l) => l.map((b) => (gone.has((b as { refId?: ID }).refId ?? '') ? { ...b, refId: keep } : b)))
  return () => slices.forEach((k) => setSlice(k, () => kept[k] as never))
}

/* ---------------------------------------------------------------- classroom */

export const lectureKey = (resId: ID, videoId: ID) => `${resId}:${videoId}`

function patchLecture(resId: ID, videoId: ID, fn: (l: LectureState) => LectureState): void {
  const k = lectureKey(resId, videoId)
  setSlice('classroom', (m) => {
    const cur = m[k] ?? { resourceId: resId, videoId, posSec: 0, notes: [], bookmarks: [], checkpoints: [], updatedAt: nowIso() }
    return { ...m, [k]: { ...fn(cur), updatedAt: nowIso() } }
  })
}

const bySec = <T extends { sec: number }>(l: T[]) => [...l].sort((a, b) => a.sec - b.sec)
const clampSec = (s: number) => Math.max(0, Math.round(Number.isFinite(s) ? s : 0))

/** Where you are in a lecture (also marks it as the one you were last in). */
export function setLecturePosition(resId: ID, videoId: ID, sec: number): void {
  patchLecture(resId, videoId, (l) => ({ ...l, posSec: clampSec(sec) }))
}

export function addLectureNote(resId: ID, videoId: ID, sec: number, text: string): void {
  const t = text.trim()
  if (!t) return
  patchLecture(resId, videoId, (l) => ({ ...l, notes: bySec([...l.notes, { id: uid('ln-'), sec: clampSec(sec), text: t, createdAt: nowIso() }]) }))
}
export function updateLectureNote(resId: ID, videoId: ID, id: ID, patch: Partial<Pick<LectureNote, 'text' | 'sec'>>): void {
  patchLecture(resId, videoId, (l) => ({ ...l, notes: bySec(l.notes.map((n) => (n.id === id ? { ...n, ...patch, ...(patch.sec !== undefined ? { sec: clampSec(patch.sec) } : {}) } : n))) }))
}
export function deleteLectureNote(resId: ID, videoId: ID, id: ID): void {
  patchLecture(resId, videoId, (l) => ({ ...l, notes: l.notes.filter((n) => n.id !== id) }))
}

export function addLectureBookmark(resId: ID, videoId: ID, sec: number, label?: string): void {
  patchLecture(resId, videoId, (l) => ({ ...l, bookmarks: bySec([...l.bookmarks, { id: uid('lb-'), sec: clampSec(sec), label: label?.trim() || undefined, createdAt: nowIso() }]) }))
}
export function deleteLectureBookmark(resId: ID, videoId: ID, id: ID): void {
  patchLecture(resId, videoId, (l) => ({ ...l, bookmarks: l.bookmarks.filter((b) => b.id !== id) }))
}

/** Puts back what was just deleted from a lecture. */
export function restoreLectureItem<K extends 'notes' | 'bookmarks' | 'checkpoints'>(resId: ID, videoId: ID, kind: K, item: LectureState[K][number]): void {
  patchLecture(resId, videoId, (l) => ({ ...l, [kind]: bySec([...(l[kind] as { id: ID; sec: number }[]).filter((x) => x.id !== item.id), item]) }))
}

/** Copies the notes, bookmarks and questions of one lecture to the same lecture elsewhere, once. The first copy is left as it was. */
export function copyLectures(pairs: { from: string; resId: ID; videoId: ID }[], marker: string): void {
  if (getState().prefs.mergedLists?.includes(marker)) return
  setSlice('classroom', (m) => {
    const next = { ...m }
    for (const { from, resId, videoId } of pairs) {
      const a = m[from]
      if (!a) continue
      const k = lectureKey(resId, videoId)
      const b = m[k]
      const join = <T extends { id: ID; sec: number }>(x: T[], y: T[] = []) => bySec([...y, ...x.filter((i) => !y.some((j) => j.id === i.id))])
      next[k] = { resourceId: resId, videoId, posSec: b && b.updatedAt > a.updatedAt ? b.posSec : a.posSec, updatedAt: b && b.updatedAt > a.updatedAt ? b.updatedAt : a.updatedAt,
        notes: join(a.notes, b?.notes), bookmarks: join(a.bookmarks, b?.bookmarks), checkpoints: join(a.checkpoints, b?.checkpoints) }
    }
    return next
  })
  setSlice('prefs', (p) => ({ ...p, mergedLists: [...(p.mergedLists ?? []), marker] }))
}

export function addCheckpoint(resId: ID, videoId: ID, sec: number, prompt: string, answer?: string): void {
  const p = prompt.trim()
  if (!p) return
  patchLecture(resId, videoId, (l) => ({ ...l, checkpoints: bySec([...l.checkpoints, { id: uid('rc-'), sec: clampSec(sec), prompt: p, answer: answer?.trim() || undefined, createdAt: nowIso() }]) }))
}
export function recordCheckpoint(resId: ID, videoId: ID, id: ID, result: 'recalled' | 'missed'): void {
  patchLecture(resId, videoId, (l) => ({ ...l, checkpoints: l.checkpoints.map((c) => (c.id === id ? { ...c, lastResult: result, lastAt: nowIso() } : c)) }))
}
export function deleteCheckpoint(resId: ID, videoId: ID, id: ID): void {
  patchLecture(resId, videoId, (l) => ({ ...l, checkpoints: l.checkpoints.filter((c) => c.id !== id) }))
}
