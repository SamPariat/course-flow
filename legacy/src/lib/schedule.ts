/**
 * The scheduling engine. Pure functions: nothing here reads or writes the store, so the same code
 * produces the preview (simulation) and, once confirmed, the plan's tasks.
 *
 * How a schedule is made:
 *  1. Each date from the first scheduling day gets a capacity: that weekday's availability (or a date override),
 *     capped by the daily maximum; zero on rest days, planned breaks and paused days. The last few study days
 *     before the deadline are kept free as buffer. Breaks marked "use buffer" release buffer days.
 *  2. The workload (and its revision sessions) is spread in proportion to each day's capacity: a load factor
 *     (workload / capacity, at most 1) sets every day's target, so light days get less, the work finishes by the
 *     deadline, and nothing is divided equally across days. When the work does not fit, every day is filled to
 *     capacity and the schedule continues past the deadline to find the realistic completion date.
 *  3. Each day is filled with sessions no longer than the session length. Items are picked by prerequisites
 *     (a topic is not started before the topics it depends on are fully scheduled), priority, difficulty,
 *     syllabus order, and, when alternating, by giving each subject its share of time in turn.
 *  4. Revision sessions are added after a topic's last session at the chosen intervals and take precedence on their day.
 * Dates are local YYYY-MM-DD strings throughout (no time zones), and ranges are inclusive.
 */
import type { ActivityKind, Availability, Pause, PlanBreak, SchedulePrefs, SubjectId, ID, Difficulty } from '../types/models'
import { addDays, diffDays, fromDateKey } from './dates'

export interface SchedItem {
  key: string
  kind: ActivityKind
  title: string
  detail?: string
  subjectId: SubjectId
  topicId?: ID
  resourceId?: ID
  /** Minutes still to schedule. */
  remainingMin: number
  /** The item's full planning estimate (sizes its revision sessions). */
  totalMin: number
  order: number
  /** 0 low, 1 normal, 2 high. */
  priority: number
  difficulty?: Difficulty
  /** Keys of items to finish scheduling first. */
  depsKeys: string[]
}

export type DayState = 'study' | 'rest' | 'break' | 'paused' | 'buffer' | 'past'

export interface SimSession {
  date: string
  key: string
  minutes: number
  part: [number, number]
  kind: ActivityKind
  title: string
  detail?: string
  subjectId: SubjectId
  topicId?: ID
  resourceId?: ID
  /** Set on revision sessions: the item revised. */
  revisionOf?: string
}

export interface SimDay {
  date: string
  state: DayState
  /** Study minutes available (after daily cap; 0 on rest, break, paused and buffer days). */
  capacityMin: number
  /** Minutes already taken by tasks kept in place (pinned or done). */
  reservedMin: number
  plannedMin: number
  /** After the target end date. */
  late: boolean
  /** Extra minutes added to make up for a break (compensation). */
  extraMin: number
}

export interface SimInput {
  items: SchedItem[]
  /** First day to schedule on (usually the plan start, or today when later). */
  from: string
  /** Target end date (inclusive). */
  end: string
  availability: Availability
  prefs: SchedulePrefs
  breaks?: PlanBreak[]
  pauses?: Pause[]
  /** Minutes already occupied per date by tasks that stay where they are. */
  reserved?: Record<string, number>
  /** Today: days before it are never scheduled. */
  today: string
  /** Subject weights for alternation (default 1). */
  weights?: Record<SubjectId, number>
}

export interface Feasibility {
  workMin: number
  revisionMin: number
  totalMin: number
  /** Capacity between the first scheduling day and the target end, excluding buffer days. */
  availableMin: number
  studyDays: number
  bufferDays: number
  requiredAvgMin: number
  capacityAvgMin: number
  shortageMin: number
  feasible: boolean
  expectedEnd?: string
  /** Minutes that could not be placed at all (no availability in the next three years). */
  unplacedMin: number
  /** When it does not fit: the shortest duration that would, and the extra time per study day needed instead. */
  suggestion?: { days: number; end: string; extraPerDayMin: number }
  /** Days given more than their usual availability (compensating a break). */
  extraDays: number
  depsOverridden: boolean
}

export interface SimResult {
  sessions: SimSession[]
  days: SimDay[]
  feasibility: Feasibility
}

const HORIZON_DAYS = 365 * 3
const MIN_CHUNK = 15
const round5 = (n: number) => Math.round(n / 5) * 5

export function inRange(d: string, start: string, end?: string): boolean {
  return d >= start && (end === undefined || d <= end)
}

/** Base capacity of a date and why (before buffer is applied). */
export function baseDay(date: string, av: Availability, breaks: PlanBreak[] = [], pauses: Pause[] = []): { min: number; state: DayState; breakMode?: PlanBreak['mode'] } {
  if (pauses.some((p) => inRange(date, p.start, p.end ?? (p.resumedOn ? addDays(p.resumedOn, -1) : undefined)))) return { min: 0, state: 'paused' }
  const br = breaks.find((b) => inRange(date, b.start, b.end))
  if (br) return { min: 0, state: 'break', breakMode: br.mode }
  const dow = fromDateKey(date).getDay()
  let min = av.dateMin?.[date] ?? av.weekdayMin[dow] ?? 0
  if (av.maxDailyMin) min = Math.min(min, av.maxDailyMin)
  return min > 0 ? { min, state: 'study' } : { min: 0, state: 'rest' }
}

/** What the weekday would normally give (used to size what a break takes away). */
function usualMin(date: string, av: Availability): number {
  const dow = fromDateKey(date).getDay()
  let min = av.dateMin?.[date] ?? av.weekdayMin[dow] ?? 0
  if (av.maxDailyMin) min = Math.min(min, av.maxDailyMin)
  return Math.max(0, min)
}

/** Inclusive end date for a start and a duration in days (30 days from Jan 1 ends Jan 30). */
export function endFor(start: string, days: number): string {
  return addDays(start, Math.max(1, Math.round(days)) - 1)
}

/** Inclusive number of days between two dates. */
export function daysBetween(start: string, end: string): number {
  return diffDays(end, start) + 1
}

/** The calendar from `from` to `end`: capacity per day, with buffer days marked and break compensation applied. */
export function buildCalendar(input: Pick<SimInput, 'from' | 'end' | 'availability' | 'breaks' | 'pauses' | 'reserved' | 'today'>): SimDay[] {
  const { availability: av, breaks = [], pauses = [], reserved = {} } = input
  const days: SimDay[] = []
  if (input.end < input.from) return days
  for (let d = input.from; d <= input.end; d = addDays(d, 1)) {
    const b = baseDay(d, av, breaks, pauses)
    const past = d < input.today
    days.push({ date: d, state: past ? 'past' : b.state, capacityMin: past ? 0 : b.min, reservedMin: reserved[d] ?? 0, plannedMin: 0, late: false, extraMin: 0 })
  }
  // Buffer: the last N study days, less one for every study day lost to a break that uses the buffer.
  const lostToBuffer = breaks.filter((b) => b.mode === 'buffer').reduce((n, b) => {
    let c = 0
    for (let d = b.start; d <= b.end; d = addDays(d, 1)) if (usualMin(d, av) > 0) c++
    return n + c
  }, 0)
  let buffer = Math.max(0, (av.bufferDays ?? 0) - lostToBuffer)
  for (let i = days.length - 1; i >= 0 && buffer > 0; i--) {
    if (days[i].state === 'study') {
      days[i].state = 'buffer'
      days[i].capacityMin = 0
      buffer--
    }
  }
  // Compensation: time lost to "make up" breaks (from the scheduling window onwards) is spread over the remaining study days,
  // in proportion to their availability, never past the daily maximum.
  const comp = breaks.filter((b) => b.mode === 'compensate')
  let lost = 0
  for (const b of comp) for (let d = b.start; d <= b.end; d = addDays(d, 1)) if (d >= input.from && d >= input.today) lost += usualMin(d, av)
  if (lost > 0) {
    const study = days.filter((x) => x.state === 'study' && x.capacityMin > 0)
    const base = study.reduce((n, x) => n + x.capacityMin, 0)
    const ceiling = av.maxDailyMin ?? Infinity
    if (base > 0) {
      for (const x of study) {
        const add = Math.min(round5((lost * x.capacityMin) / base), Math.max(0, ceiling - x.capacityMin), x.capacityMin)
        x.extraMin = add
        x.capacityMin += add
      }
    }
  }
  for (const x of days) x.capacityMin = Math.max(0, x.capacityMin - x.reservedMin)
  return days
}

interface Queue {
  item: SchedItem
  left: number
  sessions: number
}

function pickOrder(prefs: SchedulePrefs) {
  const diffRank: Record<string, number> = { difficult: 0, moderate: 1, easy: 2 }
  return (a: SchedItem, b: SchedItem) => {
    if (prefs.priorityFirst && a.priority !== b.priority) return b.priority - a.priority
    if (prefs.difficultyOrder !== 'none') {
      const da = diffRank[a.difficulty ?? 'moderate']
      const db = diffRank[b.difficulty ?? 'moderate']
      if (da !== db) return prefs.difficultyOrder === 'hard-first' ? da - db : db - da
    }
    return a.order - b.order
  }
}

/** Runs the schedule: sessions per day, the calendar, and the feasibility summary. */
export function simulate(input: SimInput): SimResult {
  const { prefs, availability: av } = input
  const from = input.from < input.today ? input.today : input.from
  const window = buildCalendar({ ...input, from })
  const items = input.items.filter((i) => i.remainingMin > 0).sort(pickOrder(prefs))
  const sessionMax = Math.max(MIN_CHUNK, av.sessionMin || 60)
  const intervals = prefs.revision.enabled ? [...prefs.revision.intervals].filter((n) => n > 0).sort((a, b) => a - b) : []
  const share = Math.max(0, prefs.revision.sharePct) / 100

  const workMin = items.reduce((n, i) => n + i.remainingMin, 0)
  const revisable = items.filter((i) => i.kind === 'reading' && i.topicId)
  const revisionEstimate = intervals.length ? revisable.reduce((n, i) => n + Math.max(10, round5(i.totalMin * share)) * intervals.length, 0) : 0
  const availableMin = window.reduce((n, d) => n + d.capacityMin, 0)
  const studyDays = window.filter((d) => d.capacityMin > 0).length
  const totalEstimate = workMin + revisionEstimate
  const loadFactor = availableMin > 0 ? Math.min(1, totalEstimate / availableMin) : 1

  // Extend past the deadline (same availability, no buffer) when needed, to find the realistic end.
  const days: SimDay[] = [...window]
  const extend = () => {
    const last = days.length ? days[days.length - 1].date : addDays(from, -1)
    const d = addDays(last, 1)
    const b = baseDay(d, av, input.breaks, input.pauses)
    const day: SimDay = { date: d, state: b.state, capacityMin: Math.max(0, b.min - (input.reserved?.[d] ?? 0)), reservedMin: input.reserved?.[d] ?? 0, plannedMin: 0, late: true, extraMin: 0 }
    days.push(day)
    return day
  }

  const queues: Queue[] = items.map((item) => ({ item, left: item.remainingMin, sessions: 0 }))
  const byKey = new Map(queues.map((q) => [q.item.key, q]))
  const placedMinBySubject = new Map<SubjectId, number>()
  const sessions: SimSession[] = []
  const revDue: { date: string; minutes: number; of: SchedItem; n: number }[] = []
  let depsOverridden = false

  const depsMet = (q: Queue) =>
    !prefs.respectDependencies || q.item.depsKeys.every((k) => {
      const d = byKey.get(k)
      return !d || d.left <= 0
    })

  const nextQueue = (): Queue | undefined => {
    const open = queues.filter((q) => q.left > 0)
    if (!open.length) return undefined
    let ready = open.filter(depsMet)
    if (!ready.length) {
      // A loop of prerequisites (or one pointing at itself): take the earliest item anyway and say so.
      depsOverridden = true
      ready = [open[0]]
    }
    if (!prefs.alternateSubjects) return ready[0]
    // Give each subject its share of time: pick the subject furthest behind its weight.
    const w = (s: SubjectId) => Math.max(0.1, input.weights?.[s] ?? prefs.subjectWeights?.[s] ?? 1)
    let best: Queue | undefined
    let bestScore = Infinity
    const seen = new Set<SubjectId>()
    for (const q of ready) {
      if (seen.has(q.item.subjectId)) continue
      seen.add(q.item.subjectId)
      const score = (placedMinBySubject.get(q.item.subjectId) ?? 0) / w(q.item.subjectId)
      if (score < bestScore) {
        bestScore = score
        best = q
      }
    }
    return best
  }

  const anyCapacity = av.weekdayMin.some((m) => m > 0) || Object.values(av.dateMin ?? {}).some((m) => m > 0)
  let lastWindowStudy = -1
  window.forEach((d, k) => { if (d.capacityMin > 0) lastWindowStudy = k })
  let cumCap = 0
  let cumPlanned = 0
  let i = 0
  let lateDays = 0
  while (true) {
    if (i >= days.length) {
      if (!queues.some((q) => q.left > 0) || !anyCapacity || lateDays++ > HORIZON_DAYS) break
      extend()
    }
    const day = days[i]
    if (!day) break
    cumCap += day.capacityMin
    // Cumulative target: whole sessions are placed as the running target catches up (never more than half a session
    // ahead), so light workloads are spaced out evenly instead of being sliced thin. The last study day before the
    // deadline, and every day after it, takes whatever still fits.
    const lastStudyDay = !day.late && i === lastWindowStudy
    const cumTarget = day.late || lastStudyDay ? Infinity : round5(cumCap * loadFactor)
    let capLeft = day.capacityMin

    // 1. Revision due today (or earlier and not yet placed) comes first, within capacity.
    for (const r of revDue.filter((x) => x.date <= day.date)) {
      if (capLeft < 10) break
      const m = Math.min(r.minutes, capLeft)
      sessions.push({ date: day.date, key: `rev:${r.of.topicId ?? r.of.key}:${r.n}`, minutes: m, part: [1, 1], kind: 'revision', title: r.of.title, detail: `Revision ${r.n} of ${intervals.length}`, subjectId: r.of.subjectId, topicId: r.of.topicId, revisionOf: r.of.key })
      day.plannedMin += m
      capLeft -= m
      revDue.splice(revDue.indexOf(r), 1)
    }

    // 2. New work, in whole sessions, up to the target and never past the day's capacity.
    let safety = 0
    while (capLeft > 0 && safety++ < 200) {
      const q = nextQueue()
      if (!q) break
      let m = Math.min(q.left, sessionMax, capLeft)
      // Avoid tiny pieces: finish an item if only a little would be left and it still fits today.
      if (q.left - m > 0 && q.left - m < 10 && q.left <= capLeft && q.left <= sessionMax + 10) m = q.left
      if (m < MIN_CHUNK && q.left > m) break
      if (m <= 0) break
      if (cumPlanned + day.plannedMin + m > cumTarget + m / 2) break
      q.left -= m
      q.sessions += 1
      sessions.push({ date: day.date, key: q.item.key, minutes: m, part: [q.sessions, 0], kind: q.item.kind, title: q.item.title, detail: q.item.detail, subjectId: q.item.subjectId, topicId: q.item.topicId, resourceId: q.item.resourceId })
      placedMinBySubject.set(q.item.subjectId, (placedMinBySubject.get(q.item.subjectId) ?? 0) + m)
      day.plannedMin += m
      capLeft -= m
      if (q.left <= 0 && intervals.length && q.item.kind === 'reading' && q.item.topicId) {
        const rm = Math.max(10, round5(q.item.totalMin * share))
        intervals.forEach((gap, n) => revDue.push({ date: addDays(day.date, gap), minutes: rm, of: q.item, n: n + 1 }))
      }
    }
    cumPlanned += day.plannedMin
    i++
  }

  // Number the parts of split items.
  const counts = new Map<string, number>()
  for (const s of sessions) counts.set(s.key, (counts.get(s.key) ?? 0) + 1)
  for (const s of sessions) s.part = [s.part[0], counts.get(s.key) ?? 1]

  const unplacedMin = queues.reduce((n, q) => n + Math.max(0, q.left), 0)
  const revisionMin = sessions.filter((s) => s.kind === 'revision').reduce((n, s) => n + s.minutes, 0)
  const totalMin = workMin + revisionMin
  const expectedEnd = sessions.length ? sessions.reduce((m, s) => (s.date > m ? s.date : m), sessions[0].date) : undefined
  const lateMin = sessions.filter((s) => s.date > input.end).reduce((n, s) => n + s.minutes, 0)
  const feasible = unplacedMin === 0 && lateMin === 0
  const shortageMin = Math.max(0, totalMin - availableMin)

  let suggestion: Feasibility['suggestion']
  if (!feasible) {
    // Shortest duration whose capacity (with the same buffer) holds the workload.
    let cap = 0
    let d = from
    let n = 0
    const buffer = av.bufferDays ?? 0
    const positive: number[] = []
    while (n < HORIZON_DAYS && anyCapacity) {
      const c = baseDay(d, av, input.breaks, input.pauses).min
      if (c > 0) positive.push(c)
      cap += c
      n++
      const bufferCap = buffer ? positive.slice(-buffer).reduce((x, y) => x + y, 0) : 0
      if (positive.length > buffer && cap - bufferCap >= totalMin) break
      d = addDays(d, 1)
    }
    const startForDuration = input.from < from ? input.from : from
    const days = daysBetween(startForDuration, d)
    suggestion = { days, end: d, extraPerDayMin: studyDays ? Math.ceil(shortageMin / studyDays / 5) * 5 : 0 }
  }

  return {
    sessions,
    days,
    feasibility: {
      workMin,
      revisionMin,
      totalMin,
      availableMin,
      studyDays,
      bufferDays: window.filter((d) => d.state === 'buffer').length,
      requiredAvgMin: studyDays ? Math.round(totalMin / studyDays) : totalMin,
      capacityAvgMin: studyDays ? Math.round(availableMin / studyDays) : 0,
      shortageMin,
      feasible,
      expectedEnd,
      unplacedMin,
      suggestion,
      extraDays: window.filter((d) => d.extraMin > 0).length,
      depsOverridden,
    },
  }
}

/** Minutes per date of a list of sessions or tasks. */
export function minutesByDate(list: { date: string; minutes?: number; estimateMin?: number }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of list) out[s.date] = (out[s.date] ?? 0) + (s.minutes ?? s.estimateMin ?? 0)
  return out
}
