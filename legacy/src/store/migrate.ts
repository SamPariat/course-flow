/**
 * Schema 1 -> 2. Runs once per browser (and on restoring an old backup):
 * - subjects become editable records (the five built-ins keep their ids);
 * - every topic gets a stored reading estimate: the study list's estimate for that topic
 *   (what was typed by hand, or 30 min plus 10 min per subtopic), recorded as the original value;
 * - resources the app added by itself (books, plan PDFs, syllabus readings) are removed; ones added by hand stay,
 *   mapped to the new resource types;
 * - study-list lectures, readings and practice become resources with their durations; times recorded become sessions;
 * - tasks added by hand, and finished study sessions, are kept as tasks outside any plan.
 */
import type {
  AppData, Bookmark, EstimateEntry, PlanTask, Resource, ResourceType, StudySession, Syllabus, TopicMeta,
} from '../types/models'
import { BUILTIN_SUBJECTS } from '../data/builtinSubjects'
import { LIBRARY } from '../data/library'
import { RECEIVED_SYLLABI } from '../data/receivedSyllabi'

/** Version-1 keys that no longer exist on their own. */
export const LEGACY_KEYS = ['tasks', 'plan', 'seeds'] as const

interface LegacyRates {
  lectureFactor: number
  lectureDefault: number
  minPerPage: number
  readingDefault: number
  minPerQuestion: number
  practiceDefault: number
  topicBase: number
  topicPerSubtopic: number
  otherDefault: number
}
const DEFAULT_RATES: LegacyRates = {
  lectureFactor: 1.5, lectureDefault: 60, minPerPage: 5, readingDefault: 45, minPerQuestion: 12, practiceDefault: 60,
  topicBase: 30, topicPerSubtopic: 10, otherDefault: 45,
}

interface LegacyPlanItem {
  id: string
  title: string
  kind: 'lecture' | 'reading' | 'practice' | 'topic' | 'other'
  subjectId?: string
  topicId?: string
  resourceId?: string
  amount?: number
  manualMin?: number
  done: boolean
  doneAt?: string
  actualMin?: number
  createdAt: string
}
interface LegacyPlan { items?: LegacyPlanItem[]; settings?: { rates?: Partial<LegacyRates> } }
interface LegacyTask {
  id: string
  title: string
  kind: 'study' | 'revision'
  subjectId?: string
  topicId?: string
  date: string
  durationMin?: number
  done: boolean
  doneAt?: string
  notes?: string
  createdAt: string
  itemId?: string
  generated?: boolean
}
interface LegacyResource {
  id: string
  title: string
  description?: string
  type: string
  subjectId: string
  unitId?: string
  topicId?: string
  url?: string
  fileRef?: string
  createdAt: string
  updatedAt: string
}

const TYPE_MAP: Record<string, ResourceType> = {
  textbook: 'book', pdf: 'pdf', notes: 'pdf', video: 'video', course: 'custom', website: 'reading', pyq: 'questions', platform: 'custom',
}

const now = () => new Date().toISOString()
const dateOf = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5)

/** Titles (per subject) of resources version 1 added by itself. */
function autoAddedKeys(): Set<string> {
  const keys = new Set<string>()
  for (const e of LIBRARY) keys.add(`${e.subjectId}|${e.title}`)
  for (const doc of RECEIVED_SYLLABI) for (const r of doc.readings) keys.add(`${doc.subjectId}|${r}`)
  for (const t of ['Operating System Concepts, 9th ed. (Silberschatz, Galvin, Gagne)', 'Operating System Concepts, 8th ed. (Silberschatz, Galvin, Gagne)']) keys.add(`os|${t}`)
  return keys
}
const AUTO_DESCRIPTION = /^Suggested reading listed in the .+ syllabus\.$/

export function migrateFromV1(raw: Record<string, unknown>): Partial<AppData> {
  const at = now()
  const syllabi = (raw.syllabi ?? {}) as Record<string, Syllabus>
  const legacyPlan = (raw.plan ?? {}) as LegacyPlan
  const rates = { ...DEFAULT_RATES, ...(legacyPlan.settings?.rates ?? {}) }
  const items = legacyPlan.items ?? []

  // 1. Reading estimates for every topic.
  const topicMeta: Record<string, TopicMeta> = { ...((raw.topicMeta ?? {}) as Record<string, TopicMeta>) }
  const typed = new Map(items.filter((i) => i.kind === 'topic' && i.topicId && i.manualMin).map((i) => [i.topicId!, i.manualMin!]))
  for (const syl of Object.values(syllabi)) {
    for (const u of syl.units ?? []) {
      for (const t of u.topics ?? []) {
        if (topicMeta[t.id]?.estimates?.length) continue
        const byHand = typed.get(t.id)
        const entry: EstimateEntry = byHand
          ? { min: byHand, at, why: 'Carried over from the study list (set by hand)' }
          : { min: rates.topicBase + rates.topicPerSubtopic * (t.subtopics?.length ?? 0), at, why: 'Carried over from the study list estimate' }
        topicMeta[t.id] = { ...(topicMeta[t.id] ?? {}), estimates: [entry] }
      }
    }
  }

  // 2. Resources: drop the ones added automatically, map the rest.
  const auto = autoAddedKeys()
  const removed = new Set<string>()
  const resources: Resource[] = []
  for (const r of (raw.resources ?? []) as LegacyResource[]) {
    if (auto.has(`${r.subjectId}|${r.title}`) || (r.description && AUTO_DESCRIPTION.test(r.description))) {
      removed.add(r.id)
      continue
    }
    resources.push({
      id: r.id, title: r.title, type: TYPE_MAP[r.type] ?? 'custom', subjectId: r.subjectId, unitId: r.unitId, topicId: r.topicId,
      url: r.url, fileRef: r.fileRef, notes: r.description, status: 'not-started', createdAt: r.createdAt ?? at, updatedAt: at,
    })
  }

  // 3. Study-list items other than topics become resources with durations; recorded times become sessions.
  const sessions: StudySession[] = []
  for (const it of items) {
    if (it.actualMin && it.actualMin > 0) {
      sessions.push({
        id: `ses-${it.id}`, subjectId: it.subjectId, topicId: it.topicId, label: it.title, date: dateOf(it.doneAt ?? it.createdAt),
        minutes: it.actualMin, source: 'manual', note: 'Recorded in the earlier study list', createdAt: at,
      })
    }
    if (it.kind === 'topic' || !it.subjectId) continue
    const status = it.done ? 'completed' : 'not-started'
    const base: Pick<Resource, 'subjectId' | 'topicId' | 'status' | 'completedAt'> = {
      subjectId: it.subjectId, topicId: it.topicId, status, completedAt: it.done ? it.doneAt : undefined,
    }
    let rec: Resource
    if (it.kind === 'lecture') {
      rec = { id: `r-${it.id}`, title: it.title, type: 'video', durationMin: it.amount ?? it.manualMin ?? rates.lectureDefault, ...base, createdAt: it.createdAt, updatedAt: at }
    } else if (it.kind === 'reading') {
      rec = { id: `r-${it.id}`, title: it.title, type: 'reading', pages: it.amount, durationMin: it.manualMin ?? (it.amount ? round5(it.amount * rates.minPerPage) : rates.readingDefault), ...base, createdAt: it.createdAt, updatedAt: at }
    } else if (it.kind === 'practice') {
      rec = { id: `r-${it.id}`, title: it.title, type: 'questions', questions: it.amount, durationMin: it.manualMin ?? (it.amount ? round5(it.amount * rates.minPerQuestion) : rates.practiceDefault), ...base, createdAt: it.createdAt, updatedAt: at }
    } else {
      rec = { id: `r-${it.id}`, title: it.title, type: 'custom', durationMin: it.manualMin ?? rates.otherDefault, ...base, createdAt: it.createdAt, updatedAt: at }
    }
    const linked = it.resourceId ? resources.find((r) => r.id === it.resourceId) : undefined
    if (linked) {
      linked.durationMin ??= rec.durationMin
      if (it.done) Object.assign(linked, { status: 'completed', completedAt: it.doneAt })
    } else resources.push(rec)
  }

  // 4. Tasks: keep those added by hand and finished planned sessions (history); drop unfinished planned ones.
  const planTasks: PlanTask[] = []
  for (const t of (raw.tasks ?? []) as LegacyTask[]) {
    if (t.generated && !t.done) continue
    const est = t.durationMin ?? 0
    planTasks.push({
      id: t.id, title: t.title, kind: t.kind === 'revision' ? 'revision' : 'custom', subjectId: t.subjectId, topicId: t.topicId,
      date: t.date, originalDate: t.date, estimateMin: est, doneMin: t.done ? est : 0, status: t.done ? 'done' : 'pending',
      completedAt: t.done ? (t.doneAt ?? at) : undefined, notes: t.notes, manual: true, createdAt: t.createdAt ?? at,
    })
  }

  const bookmarks = ((raw.bookmarks ?? []) as Bookmark[]).filter((b) => !(b.kind === 'resource' && removed.has(b.id)))
  const prefs = { ...((raw.prefs ?? {}) as Record<string, unknown>) }
  delete prefs.theme

  return {
    ...(raw as Partial<AppData>),
    subjects: BUILTIN_SUBJECTS.map((s) => ({ ...s })),
    syllabi,
    topicMeta,
    resources,
    bookmarks,
    sessions: [...((raw.sessions ?? []) as StudySession[]), ...sessions],
    planTasks: [...((raw.planTasks ?? []) as PlanTask[]), ...planTasks],
    prefs: prefs as unknown as AppData['prefs'],
  }
}
