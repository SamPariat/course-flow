import type { AppData, ID, Subtopic, SubjectId, Syllabus, Topic, TopicProgress, TopicStatus, Unit } from '../types/models'
import { listSubjects } from '../data/subjects'

export interface TopicEntry {
  subjectId: SubjectId
  unit: Unit
  unitIndex: number
  topic: Topic
  /** Position of the topic in its subject, across units. */
  order: number
}

export interface Index {
  topics: TopicEntry[]
  byTopic: Map<ID, TopicEntry>
  bySubject: Map<SubjectId, TopicEntry[]>
  units: Map<ID, { subjectId: SubjectId; unit: Unit; unitIndex: number }>
  subtopics: { subjectId: SubjectId; topic: Topic; unit: Unit; subtopic: Subtopic }[]
}

const cache = new WeakMap<object, { subjects: unknown; idx: Index }>()

/** Flat index of every unit, topic and subtopic, in subject order. Cached per syllabi object and subject list. */
export function buildIndex(syllabi: AppData['syllabi']): Index {
  const subjects = listSubjects()
  const hit = cache.get(syllabi)
  if (hit && hit.subjects === subjects) return hit.idx
  const idx: Index = { topics: [], byTopic: new Map(), bySubject: new Map(), units: new Map(), subtopics: [] }
  for (const s of subjects) {
    const syl = syllabi[s.id]
    const list: TopicEntry[] = []
    if (syl) {
      let order = 0
      syl.units.forEach((unit, unitIndex) => {
        idx.units.set(unit.id, { subjectId: s.id, unit, unitIndex })
        for (const topic of unit.topics) {
          const e: TopicEntry = { subjectId: s.id, unit, unitIndex, topic, order: order++ }
          list.push(e)
          idx.topics.push(e)
          idx.byTopic.set(topic.id, e)
          for (const st of topic.subtopics) idx.subtopics.push({ subjectId: s.id, topic, unit, subtopic: st })
        }
      })
    }
    idx.bySubject.set(s.id, list)
  }
  cache.set(syllabi, { subjects, idx })
  return idx
}

export function statusOf(p: Record<ID, TopicProgress>, topicId: ID): TopicStatus {
  return p[topicId]?.status ?? 'not-started'
}

export interface CompletionStats {
  units: number
  topics: number
  completed: number
  inProgress: number
  remaining: number
  pct: number
}

export function completion(entries: TopicEntry[], progress: Record<ID, TopicProgress>, units?: number): CompletionStats {
  let completed = 0
  let inProgress = 0
  for (const e of entries) {
    const st = statusOf(progress, e.topic.id)
    if (st === 'completed') completed++
    else if (st === 'in-progress') inProgress++
  }
  const topics = entries.length
  return {
    units: units ?? new Set(entries.map((e) => e.unit.id)).size,
    topics,
    completed,
    inProgress,
    remaining: topics - completed,
    pct: topics ? Math.round((completed / topics) * 100) : 0,
  }
}

export function subjectStats(data: AppData, subjectId: SubjectId): CompletionStats {
  const idx = buildIndex(data.syllabi)
  const syl = data.syllabi[subjectId]
  return completion(idx.bySubject.get(subjectId) ?? [], data.progress, syl?.units.length ?? 0)
}

export function unitStats(unit: Unit, progress: Record<ID, TopicProgress>): CompletionStats {
  let completed = 0
  let inProgress = 0
  for (const t of unit.topics) {
    const st = statusOf(progress, t.id)
    if (st === 'completed') completed++
    else if (st === 'in-progress') inProgress++
  }
  const topics = unit.topics.length
  return { units: 1, topics, completed, inProgress, remaining: topics - completed, pct: topics ? Math.round((completed / topics) * 100) : 0 }
}

/** The topic to open from "Continue learning": the last one opened, else the first one not completed. */
export function continueTopic(data: AppData, subjectId: SubjectId): TopicEntry | undefined {
  const idx = buildIndex(data.syllabi)
  const list = idx.bySubject.get(subjectId) ?? []
  if (!list.length) return undefined
  let best: TopicEntry | undefined
  let bestAt = ''
  for (const e of list) {
    const at = data.progress[e.topic.id]?.lastOpened
    if (at && at > bestAt && statusOf(data.progress, e.topic.id) !== 'completed') {
      best = e
      bestAt = at
    }
  }
  return best ?? list.find((e) => statusOf(data.progress, e.topic.id) !== 'completed') ?? list[0]
}

export function neighbours(idx: Index, topicId: ID): { prev?: TopicEntry; next?: TopicEntry } {
  const e = idx.byTopic.get(topicId)
  if (!e) return {}
  const list = idx.bySubject.get(e.subjectId) ?? []
  return { prev: list[e.order - 1], next: list[e.order + 1] }
}

export function unitDisplay(u: Unit): string {
  return u.title ? `${u.label}: ${u.title}` : u.label
}

/** "Unit 2 · Process synchronization" style context line for a topic. */
export function topicContext(e: TopicEntry): string {
  return [e.unit.label, e.topic.group].filter(Boolean).join(' · ')
}

/** A syllabus heading as it reads in front of a topic: "Overview of Operating systems" is "Operating systems". */
export function groupName(group: string): string {
  return capital(group.replace(/^(overview of|the) /i, '').replace(/ concept$/i, ''))
}

// "iOS" and "n-Queen" keep their small first letter
const capital = (s: string) => (/^[a-z]{2,}/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s)

/** Whether the name already carries its heading ("deadlock prevention" under Deadlocks). */
const says = (title: string, heading: string) => title.toLowerCase().includes(heading.toLowerCase().replace(/s$/, ''))

/** A topic's name where its heading is not on screen: a piece of a sentence or a lone word gets the heading in front. */
export function topicName(t: Pick<Topic, 'title' | 'group'>): string {
  const piece = /^[a-z]/.test(t.title) || !/\s/.test(t.title.trim())
  const heading = t.group ? groupName(t.group) : ''
  return heading && piece && !says(t.title, heading) ? `${heading}: ${t.title}` : capital(t.title)
}

/** A topic's own words, for a list that already shows its heading. */
export function topicUnderHeading(t: Topic): string {
  return `${t.number ? `${t.number} ` : ''}${t.title.charAt(0).toUpperCase()}${t.title.slice(1)}`
}

export function topicLabel(t: Topic): string {
  return t.number ? `${t.number} ${topicName(t)}` : topicName(t)
}

export function syllabusOf(data: AppData, s: SubjectId): Syllabus | undefined {
  return data.syllabi[s]
}
