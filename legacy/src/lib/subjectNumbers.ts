/**
 * The real numbers of one subject, for the Subjects pages: lectures and lecture hours from your Course Planner courses,
 * syllabus questions, topics ticked and days to the exam. Nothing here is estimated.
 */
import { coveredHrs, isCovered, type CourseWatch } from '../courseplanner/coverage'
import type { AppData, Syllabus } from '../types/models'
import { diffDays } from './dates'
import { lastAttemptByQuestion } from './questions'

export interface PlannerCourse {
  id: string
  subjectId: string
  resId: string
  examDate: string
  watch: CourseWatch
  /** Where each lecture starts and ends, in hours into the course at normal speed. */
  lectures: { id: string; from: number; to: number }[]
  sections: { label: string; spans: [number, number][] }[]
  /** The first lecture of the syllabus topics the planner knows it for (lecture numbers, from 1). */
  topicLectures: { title: string; lecture: number }[]
}

export interface Count {
  done: number
  total: number
}

export interface LectureRef {
  resId: string
  videoId: string
}

export interface UnitNumbers {
  id: string
  /** Hours of lecture video, and how many of them are watched. */
  hours: number
  watched: number
  lectures: Count
  questions: Count
  topics: Count
  /** Labels of the other units some of this unit's lectures also teach. */
  sharedWith: string[]
  first?: LectureRef
  /** The first of its lectures not watched yet. */
  next?: LectureRef
  topicLecture: Record<string, LectureRef>
}

export interface SubjectNumbers {
  /** Whether the lectures can be told apart by unit. When not, only the course totals are real. */
  split: boolean
  hours: number
  watched: number
  /** Hours of lectures that teach none of the syllabus units. */
  outside: number
  /** And how many of those are watched. */
  outsideWatched: number
  /** The first lecture of the course not watched yet. */
  next?: LectureRef
  lectures: Count
  questions: Count
  topics: Count
  exam?: { date: string; days: number }
  units: UnitNumbers[]
}

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 }

/** "Unit III & IV" → [3, 4]. Sections past the syllabus ("Unit V+") and other headings give none. */
export function unitsOfLabel(label: string): number[] {
  const m = /^Unit\s+((?:[IVX]+|\d+)(?:\s*&\s*(?:[IVX]+|\d+))*)(?![+\w])/.exec(label)
  if (!m) return []
  return m[1].split('&').map((x) => ROMAN[x.trim()] ?? Number(x.trim())).filter((n) => n > 0)
}

type Stretch = [number, number]

function merge(spans: Stretch[]): Stretch[] {
  const out: Stretch[] = []
  for (const [a, b] of [...spans].sort((u, v) => u[0] - v[0])) {
    const last = out[out.length - 1]
    if (last && a <= last[1] + 1e-9) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

const hoursOf = (spans: Stretch[]) => spans.reduce((n, [a, b]) => n + b - a, 0)
const watchedOf = (watch: CourseWatch, spans: Stretch[]) => spans.reduce((n, [a, b]) => n + coveredHrs(watch, a, b), 0)
const holds = (spans: Stretch[], at: number) => spans.some(([a, b]) => at >= a && at < b)
const overlap = (x: Stretch[], y: Stretch[]) => x.reduce((n, [a, b]) => n + y.reduce((m, [c, d]) => m + Math.max(0, Math.min(b, d) - Math.max(a, c)), 0), 0)
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export function subjectNumbers({ subjectId, syllabus, courses, data, bookRows, today }: {
  subjectId: string
  syllabus?: Syllabus
  courses: PlannerCourse[]
  data: Pick<AppData, 'questions' | 'attempts' | 'progress' | 'prefs'>
  /** The subject's book questions; unit 0 is outside the syllabus. */
  bookRows: { id: string; unit: number }[]
  today: string
}): SubjectNumbers {
  const mine = courses.filter((c) => c.subjectId === subjectId && c.lectures.length)
  const units = syllabus?.units ?? []
  const numberOf = units.map((u, i) => unitsOfLabel(u.label ?? '')[0] ?? i + 1)
  const split = mine.length > 0 && mine.every((c) => c.sections.some((s) => unitsOfLabel(s.label).length))

  // For each course, the stretches of video that teach each unit.
  const taught = mine.map((c) => numberOf.map((n) => (split ? merge(c.sections.filter((s) => unitsOfLabel(s.label).includes(n)).flatMap((s) => s.spans)) : [])))

  // Which questions count for which unit: the syllabus book questions, and your own.
  const unitOfQuestion = new Map<string, number>()
  bookRows.forEach((r) => { if (r.unit > 0) unitOfQuestion.set(r.id, r.unit) })
  data.questions.filter((q) => q.subjectId === subjectId).forEach((q) => {
    const i = units.findIndex((u) => u.id === q.unitId)
    if (i >= 0) unitOfQuestion.set(q.id, numberOf[i])
  })
  const attempted = lastAttemptByQuestion(data.attempts)
  const questionsIn = (n?: number): Count => {
    let done = 0
    let total = 0
    unitOfQuestion.forEach((unit, id) => {
      if (n !== undefined && unit !== n) return
      total++
      if (attempted.has(id)) done++
    })
    return { done, total }
  }

  const lectureCount = (filter?: (course: number, mid: number) => boolean): Count => {
    let done = 0
    let total = 0
    mine.forEach((c, k) => c.lectures.forEach((l) => {
      if (filter && !filter(k, (l.from + l.to) / 2)) return
      total++
      if (isCovered(c.watch, l.from, l.to)) done++
    }))
    return { done, total }
  }

  const firstUnwatched = (c: PlannerCourse, spans?: Stretch[]): LectureRef | undefined => {
    const l = c.lectures.find((x) => (!spans || holds(spans, (x.from + x.to) / 2)) && !isCovered(c.watch, x.from, x.to))
    return l && { resId: c.resId, videoId: l.id }
  }

  const unitNumbers: UnitNumbers[] = units.map((u, i) => {
    let first: LectureRef | undefined
    let next: LectureRef | undefined
    const topicLecture: Record<string, LectureRef> = {}
    mine.forEach((c, k) => {
      const lecture = c.lectures.find((l) => holds(taught[k][i], (l.from + l.to) / 2))
      first ??= lecture && { resId: c.resId, videoId: lecture.id }
      next ??= firstUnwatched(c, taught[k][i])
      u.topics.forEach((t) => {
        const title = plain(t.title)
        const known = c.topicLectures.find((x) => title === plain(x.title) || title.startsWith(`${plain(x.title)} `))
        const video = known && c.lectures[known.lecture - 1]
        if (video) topicLecture[t.id] ??= { resId: c.resId, videoId: video.id }
      })
    })
    return {
      id: u.id,
      hours: mine.reduce((n, _, k) => n + hoursOf(taught[k][i]), 0),
      watched: mine.reduce((n, c, k) => n + watchedOf(c.watch, taught[k][i]), 0),
      lectures: split ? lectureCount((k, mid) => holds(taught[k][i], mid)) : { done: 0, total: 0 },
      questions: questionsIn(numberOf[i]),
      topics: { done: u.topics.filter((t) => data.progress[t.id]?.status === 'completed').length, total: u.topics.length },
      // More than three minutes in common, not the rounding where one block ends and the next begins.
      sharedWith: units.filter((_, j) => j !== i && mine.some((__, k) => overlap(taught[k][i], taught[k][j]) > 0.05)).map((x) => x.label),
      first,
      next,
      topicLecture,
    }
  })

  // Every lecture of the course once, however many units share it.
  const whole = mine.map((c) => merge(c.lectures.map((l): Stretch => [l.from, l.to])))
  const hours = whole.reduce((n, spans) => n + hoursOf(spans), 0)
  const watched = mine.reduce((n, c, k) => n + watchedOf(c.watch, whole[k]), 0)
  const watchedInUnits = split ? mine.reduce((n, c, k) => n + watchedOf(c.watch, merge(taught[k].flat())), 0) : 0
  const inUnits = split ? mine.reduce((n, _, k) => n + hoursOf(merge(taught[k].flat())), 0) : 0

  const dates = [
    ...Object.values(data.prefs.assessments ?? {})
      .filter((a) => a.subjectId === subjectId && (a.kind === 'midsem' || a.kind === 'endsem') && !a.done)
      .map((a) => a.date),
    ...mine.map((c) => c.examDate),
  ].filter((d) => d && d >= today).sort()

  return {
    split,
    hours,
    watched,
    outside: split ? Math.max(0, hours - inUnits) : 0,
    outsideWatched: split ? Math.max(0, watched - watchedInUnits) : 0,
    next: mine.map((c) => firstUnwatched(c)).find(Boolean),
    lectures: lectureCount(),
    questions: questionsIn(),
    topics: { done: unitNumbers.reduce((n, u) => n + u.topics.done, 0), total: unitNumbers.reduce((n, u) => n + u.topics.total, 0) },
    exam: dates[0] ? { date: dates[0], days: diffDays(dates[0], today) } : undefined,
    units: unitNumbers,
  }
}
