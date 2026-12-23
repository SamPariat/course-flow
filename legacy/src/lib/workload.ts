/**
 * The academic workload: what needs to be studied and how long it is estimated to take.
 * Total workload = reading + lectures + practice + revision + custom activities.
 * Each item has a stable key, so an item is counted once however many ways it is reached
 * (a resource linked to a topic and to its subject is still one item).
 */
import type {
  ActivityKind, AppData, Difficulty, ID, ItemProgress, Priority, Resource, ResourceType, SubjectId, Topic, TopicMeta, Unit,
} from '../types/models'
import { listSubjects } from '../data/subjects'
import { groupName } from './derive'
import { bookIndex, loadedBookCatalog, sectionId, sectionTitle } from './bookQuestions'
import { lastAttemptByQuestion } from './questions'

export const KINDS: ActivityKind[] = ['reading', 'lecture', 'practice', 'revision', 'custom']
export const KIND_LABEL: Record<ActivityKind, string> = {
  reading: 'Reading', lecture: 'Lectures', practice: 'Practice', revision: 'Revision', custom: 'Custom',
}
export const KIND_ONE: Record<ActivityKind, string> = {
  reading: 'Reading', lecture: 'Lecture', practice: 'Practice', revision: 'Revision', custom: 'Activity',
}

export const RESOURCE_KIND: Record<ResourceType, ActivityKind> = {
  video: 'lecture', playlist: 'lecture', book: 'reading', reading: 'reading', pdf: 'reading', questions: 'practice', revision: 'revision', custom: 'custom',
}

/** The study list's estimate rule, carried over: 30 min a topic plus 10 min per subtopic. */
export const TOPIC_BASE_MIN = 30
export const TOPIC_PER_SUBTOPIC_MIN = 10

export function defaultTopicEstimate(t: Pick<Topic, 'subtopics'>): number {
  return TOPIC_BASE_MIN + TOPIC_PER_SUBTOPIC_MIN * (t.subtopics?.length ?? 0)
}

/** The reading estimate in use (the last recorded value), or the default rule when none is stored. */
export function topicEstimate(meta: TopicMeta | undefined, t: Pick<Topic, 'subtopics'>): number {
  const e = meta?.estimates
  return e && e.length ? e[e.length - 1].min : defaultTopicEstimate(t)
}

export function originalTopicEstimate(meta: TopicMeta | undefined, t: Pick<Topic, 'subtopics'>): number {
  const e = meta?.estimates
  return e && e.length ? e[0].min : defaultTopicEstimate(t)
}

/** A topic's name with the syllabus heading it sits under, e.g. "CPU scheduling: criteria". */
export function topicTitle(t: Pick<Topic, 'title' | 'group'>): string {
  const heading = t.group ? groupName(t.group) : ''
  return heading && !t.title.toLowerCase().includes(heading.toLowerCase()) ? `${heading}: ${t.title}` : t.title
}

export const topicKey = (id: ID) => `topic:${id}`
export const resKey = (id: ID) => `res:${id}`
export const vidKey = (resId: ID, videoId: ID) => `vid:${resId}:${videoId}`
/** A book section's questions: bq:<subject>-<book>:<section>. */
export const bookSectionKey = (section: string) => `bq:${section}`
export const DEFAULT_BOOK_QUESTION_MIN = 10
export const bookQuestionMin = (data: Pick<AppData, 'prefs'>) => Math.max(1, data.prefs.bookQuestionMin ?? DEFAULT_BOOK_QUESTION_MIN)

export function parseKey(key: string): { type: 'topic' | 'res' | 'vid' | 'rev' | 'bq' | 'other'; id?: ID; videoId?: ID } {
  if (key.startsWith('bq:')) return { type: 'bq', id: key.slice(3) }
  const [type, a, b] = key.split(':')
  if (type === 'topic') return { type, id: a }
  if (type === 'res') return { type, id: a }
  if (type === 'vid') return { type, id: a, videoId: b }
  if (type === 'rev') return { type, id: a }
  return { type: 'other' }
}

export const PRIORITY_RANK: Record<Priority, number> = { high: 2, normal: 1, low: 0 }
export const PRIORITY_LABEL: Record<Priority, string> = { high: 'High', normal: 'Normal', low: 'Low' }

export interface WorkItem {
  key: string
  kind: ActivityKind
  /** What to study: the topic or resource name. */
  title: string
  /** Resource or video title shown under the topic. */
  detail?: string
  subjectId: SubjectId
  unitId?: ID
  topicId?: ID
  resourceId?: ID
  videoId?: ID
  estimateMin: number
  /** Completed (minutes of the estimate), from any plan or marked by hand. */
  doneMin: number
  /** Position in syllabus order across all subjects. */
  order: number
  priority: number
  difficulty?: Difficulty
  /** Topics this item's topic depends on. */
  dependsOnTopics: ID[]
  /** For a book section's questions: the book ("os-S"), whether the section is mapped to the syllabus, its questions. */
  book?: { bookId: string; inSyllabus: boolean; questionIds: ID[]; section: string }
}

/** Playlist totals in seconds. */
export function playlistTotals(r: Pick<Resource, 'videos'>): { count: number; doneCount: number; totalSec: number; doneSec: number; remainingSec: number; pct: number } {
  const v = r.videos ?? []
  const totalSec = v.reduce((n, x) => n + (x.sec || 0), 0)
  const doneSec = v.filter((x) => x.done).reduce((n, x) => n + (x.sec || 0), 0)
  const doneCount = v.filter((x) => x.done).length
  const pct = totalSec > 0 ? Math.round((doneSec / totalSec) * 100) : v.length ? Math.round((doneCount / v.length) * 100) : 0
  return { count: v.length, doneCount, totalSec, doneSec, remainingSec: totalSec - doneSec, pct }
}

/** A resource's estimated workload in minutes (a playlist's is the sum of its videos). */
export function resourceMinutes(r: Resource): number {
  if (r.type === 'playlist') return Math.round(playlistTotals(r).totalSec / 60)
  return r.durationMin ?? 0
}

const capDone = (p: ItemProgress | undefined, est: number) => Math.min(est, Math.max(0, p?.doneMin ?? 0))

interface Cache {
  catalog: unknown
  questions: unknown
  attempts: unknown
  prefs: unknown
  subjects: unknown
  syllabi: unknown
  topicMeta: unknown
  resources: unknown
  progress: unknown
  itemProgress: unknown
  items: WorkItem[]
  all: WorkItem[]
}
let cache: Cache | undefined

/**
 * Every workload item, in syllabus order: topics' reading and your resources. This is the academic workload the
 * dashboard and analytics count. Questions from your books are not in it (thousands of them, optional); a plan that
 * schedules them gets them from planningItems.
 */
export function workItems(data: AppData): WorkItem[] {
  return build(data).items
}

/** workItems plus one item per book section of questions in your bank, for choosing what a plan schedules. */
export function planningItems(data: AppData): WorkItem[] {
  return build(data).all
}

function build(data: AppData): Cache {
  const subjects = data.subjects
  const catalog = loadedBookCatalog()
  if (
    cache && cache.catalog === catalog && cache.questions === data.questions && cache.attempts === data.attempts && cache.prefs === data.prefs &&
    cache.subjects === subjects && cache.syllabi === data.syllabi && cache.topicMeta === data.topicMeta &&
    cache.resources === data.resources && cache.progress === data.progress && cache.itemProgress === data.itemProgress
  ) return cache

  const items: WorkItem[] = []
  let order = 0
  const topicOrder = new Map<ID, { order: number; unit: Unit; topic: Topic; subjectId: SubjectId }>()
  for (const s of listSubjects()) {
    const syl = data.syllabi[s.id]
    if (!syl) continue
    for (const unit of syl.units) {
      for (const topic of unit.topics) {
        const meta = data.topicMeta[topic.id]
        const est = topicEstimate(meta, topic)
        const key = topicKey(topic.id)
        topicOrder.set(topic.id, { order, unit, topic, subjectId: s.id })
        if (est > 0) {
          const completed = data.progress[topic.id]?.status === 'completed'
          items.push({
            key, kind: 'reading', title: topicTitle(topic), subjectId: s.id, unitId: unit.id, topicId: topic.id, estimateMin: est,
            doneMin: completed ? est : capDone(data.itemProgress[key], est), order, priority: PRIORITY_RANK[meta?.priority ?? 'normal'],
            difficulty: meta?.difficulty, dependsOnTopics: meta?.dependsOn ?? [],
          })
        }
        order += 1
      }
    }
    order += 1
  }

  // Resources sit right after their topic, or after their subject's topics when not linked to a topic.
  const subjectEnd = new Map<SubjectId, number>()
  for (const v of topicOrder.values()) subjectEnd.set(v.subjectId, Math.max(subjectEnd.get(v.subjectId) ?? 0, v.order))
  data.resources.forEach((r, i) => {
    const t = r.topicId ? topicOrder.get(r.topicId) : undefined
    const base = t ? t.order + 0.5 : (subjectEnd.get(r.subjectId) ?? 1e6) + 0.7
    const meta = r.topicId ? data.topicMeta[r.topicId] : undefined
    const common = {
      subjectId: r.subjectId, unitId: t?.unit.id ?? r.unitId, topicId: r.topicId, resourceId: r.id,
      priority: PRIORITY_RANK[r.priority ?? meta?.priority ?? 'normal'], difficulty: meta?.difficulty, dependsOnTopics: meta?.dependsOn ?? [],
    }
    const title = t ? topicTitle(t.topic) : r.title
    if (r.type === 'playlist') {
      ;(r.videos ?? []).forEach((v, j) => {
        const est = Math.round((v.sec || 0) / 60)
        if (est <= 0) return
        const key = vidKey(r.id, v.id)
        // A video placed under a topic (or a unit) is planned there; otherwise where its playlist is.
        const vt = v.topicIds?.map((id) => topicOrder.get(id)).find(Boolean)
        const unitTopics = !vt && v.unitId ? [...topicOrder.values()].filter((x) => x.unit.id === v.unitId) : []
        const vBase = vt ? vt.order + 0.5 : unitTopics.length ? Math.max(...unitTopics.map((x) => x.order)) + 0.55 : base
        items.push({ ...common, ...(vt ? { unitId: vt.unit.id, topicId: vt.topic.id } : unitTopics.length ? { unitId: v.unitId, topicId: undefined } : {}),
          key, kind: 'lecture', title: vt ? topicTitle(vt.topic) : title, detail: `${r.title}: ${v.title}`, videoId: v.id, estimateMin: est,
          doneMin: v.done ? est : capDone(data.itemProgress[key], est), order: vBase + i / 1e4 + j / 1e7 })
      })
      return
    }
    const est = r.durationMin ?? 0
    if (est <= 0) return
    const key = resKey(r.id)
    items.push({ ...common, key, kind: RESOURCE_KIND[r.type], title, detail: r.title, estimateMin: est,
      doneMin: r.status === 'completed' ? est : capDone(data.itemProgress[key], est), order: base + i / 1e4 })
  })

  items.sort((a, b) => a.order - b.order)
  const all = [...items]
  // Questions from your books: one item per book section (the questions of it that are in your bank), right after the
  // last topic of the section's unit (or after the subject's topics), each book in its reading order.
  const idx = catalog ? bookIndex() : null
  if (idx) {
    const perQ = bookQuestionMin(data)
    const unitEnd = new Map<ID, number>()
    for (const v of topicOrder.values()) unitEnd.set(v.unit.id, Math.max(unitEnd.get(v.unit.id) ?? 0, v.order))
    const tried = new Set(lastAttemptByQuestion(data.attempts).keys())
    const groups = new Map<string, { info: NonNullable<ReturnType<typeof idx.get>>; ids: ID[]; tried: number; first: number }>()
    for (const q of data.questions) {
      const info = q.type === 'book' ? idx.get(q.id) : undefined
      if (!info) continue
      const sid = sectionId(info) + (info.row[6] ? '' : '~')
      const g = groups.get(sid)
      if (g) {
        g.ids.push(q.id)
        if (tried.has(q.id)) g.tried += 1
        g.first = Math.min(g.first, info.ord)
      } else groups.set(sid, { info, ids: [q.id], tried: tried.has(q.id) ? 1 : 0, first: info.ord })
    }
    // Each book keeps its reading order: walking its sections in that order, a section is placed after the topics of
    // its unit, and never before the section that comes before it in the book.
    const subjectStart = new Map<SubjectId, number>()
    for (const v of topicOrder.values()) subjectStart.set(v.subjectId, Math.min(subjectStart.get(v.subjectId) ?? Infinity, v.order))
    const byBookId = new Map<string, [string, typeof groups extends Map<string, infer G> ? G : never][]>()
    for (const e of groups) {
      const id = `${e[1].info.subject.subjectId}-${e[1].info.book.key}`
      const l = byBookId.get(id)
      if (l) l.push(e)
      else byBookId.set(id, [e])
    }
    for (const list of byBookId.values()) {
      list.sort((a, b) => a[1].first - b[1].first)
      const subjectId = list[0][1].info.subject.subjectId
      let anchor = (subjectStart.get(subjectId) ?? (subjectEnd.get(subjectId) ?? 1e6) + 1) - 0.5
      for (const [sid, g] of list) {
        const { info } = g
        const unitId = info.row[5] ? `${info.subject.docId}-u${info.row[5]}` : undefined
        const end = unitId !== undefined ? unitEnd.get(unitId) : undefined
        if (end !== undefined) anchor = Math.max(anchor, end + 0.6)
        const key = bookSectionKey(sid)
        const est = g.ids.length * perQ
        all.push({
          key, kind: 'practice', title: sectionTitle(info), detail: `${g.ids.length} ${g.ids.length === 1 ? 'question' : 'questions'} from ${info.book.title}`,
          subjectId, unitId: end !== undefined ? unitId : undefined, estimateMin: est,
          doneMin: Math.max(Math.min(est, g.tried * perQ), capDone(data.itemProgress[key], est)), order: anchor + (info.bookIndex * 1e5 + g.first) / 1e8,
          priority: PRIORITY_RANK.normal, dependsOnTopics: [],
          book: { bookId: `${subjectId}-${info.book.key}`, inSyllabus: !!info.row[6], questionIds: g.ids, section: sid.replace(/~$/, '') },
        })
      }
    }
  }

  all.sort((a, b) => a.order - b.order)
  cache = { catalog, questions: data.questions, attempts: data.attempts, prefs: data.prefs, subjects, syllabi: data.syllabi, topicMeta: data.topicMeta, resources: data.resources, progress: data.progress, itemProgress: data.itemProgress, items, all }
  return cache
}

export interface Totals {
  estimateMin: number
  doneMin: number
  remainingMin: number
  count: number
  pct: number
}

export function totals(items: WorkItem[]): Totals {
  let estimateMin = 0
  let doneMin = 0
  for (const i of items) {
    estimateMin += i.estimateMin
    doneMin += i.doneMin
  }
  return { estimateMin, doneMin, remainingMin: estimateMin - doneMin, count: items.length, pct: estimateMin ? Math.round((doneMin / estimateMin) * 100) : 0 }
}

/** Totals grouped by subject, unit, topic or activity kind, in first-seen (syllabus) order. */
export function groupTotals(items: WorkItem[], by: 'subject' | 'unit' | 'topic' | 'kind'): Map<string, Totals & { items: WorkItem[] }> {
  const m = new Map<string, WorkItem[]>()
  for (const i of items) {
    const k = by === 'subject' ? i.subjectId : by === 'unit' ? (i.unitId ?? `${i.subjectId}:none`) : by === 'topic' ? (i.topicId ?? `${i.subjectId}:none`) : i.kind
    const list = m.get(k)
    if (list) list.push(i)
    else m.set(k, [i])
  }
  const out = new Map<string, Totals & { items: WorkItem[] }>()
  for (const [k, list] of m) out.set(k, { ...totals(list), items: list })
  return out
}

/** Planning estimate: the item's estimate scaled by the pace approved for its kind (estimates themselves are never rewritten). */
export function planningFactor(data: Pick<AppData, 'calibration'>, kind: ActivityKind): number {
  return data.calibration[kind]?.factor ?? 1
}
