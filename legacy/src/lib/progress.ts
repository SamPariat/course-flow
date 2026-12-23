/**
 * Progress analytics, all derived from stored records (never stored themselves).
 * Workload figures are estimated minutes of academic work; study time is the actual time recorded in sessions.
 * The two are kept apart throughout.
 */
import type { ActivityKind, AppData, ID, PlanTask, StudyPlan, SubjectId } from '../types/models'
import { addDays, diffDays, todayKey, weekStart } from './dates'
import { dayCapacity, doneOn, isPausedOn, performance } from './planStats'
import { groupTotals, KINDS, totals, workItems, originalTopicEstimate, topicEstimate, type WorkItem } from './workload'
import { buildIndex, topicName } from './derive'

/** Plans that count in analytics: everything except drafts (archived plans keep their history). */
export function analyticPlans(data: Pick<AppData, 'plans'>, planId?: ID): StudyPlan[] {
  return data.plans.filter((p) => p.status !== 'draft' && (!planId || p.id === planId))
}

/** Planned work: the current schedule of each plan (not archived), and tasks outside plans when looking at everything. */
export function plannedTasks(data: Pick<AppData, 'plans' | 'planTasks'>, planId?: ID): PlanTask[] {
  const current = new Map(analyticPlans(data, planId).filter((p) => planId || p.status !== 'archived').map((p) => [p.id, p.versionId]))
  return data.planTasks.filter((t) => (t.planId ? current.get(t.planId) === t.versionId : !planId))
}

/** Work actually recorded: tasks of every version (work done before a restart still happened). */
export function workedTasks(data: Pick<AppData, 'plans' | 'planTasks'>, planId?: ID): PlanTask[] {
  const ids = new Set(analyticPlans(data, planId).map((p) => p.id))
  return data.planTasks.filter((t) => t.doneMin > 0 && (t.planId ? ids.has(t.planId) : !planId))
}

export interface DayPoint {
  date: string
  plannedMin: number
  doneMin: number
  actualMin: number
  /** Available time (one plan only). */
  capacityMin?: number
  scheduled: number
  completed: number
  /** A study day of an active plan: available time, not a break, pause or rest day. */
  active: boolean
  blocked: boolean
}

function activeOn(plans: StudyPlan[], d: string, today: string): { active: boolean; blocked: boolean; capacity: number } {
  let active = false
  let blocked = false
  let capacity = 0
  for (const p of plans) {
    if (d < (p.actualStart ?? p.currentStart) || d > p.currentEnd) continue
    if (isPausedOn(p, d, today)) { blocked = true; continue }
    const c = dayCapacity(p, d)
    if (c.state === 'break' || c.state === 'paused') blocked = true
    else if (c.min > 0) { active = true; capacity += c.min }
  }
  return { active, blocked: blocked && !active, capacity }
}

/** Day by day: workload planned, workload completed (on the day it was recorded), and study time. */
export function daySeries(data: AppData, from: string, to: string, planId?: ID, today = todayKey()): DayPoint[] {
  const planned = plannedTasks(data, planId)
  const worked = workedTasks(data, planId)
  const plans = analyticPlans(data, planId).filter((p) => p.status !== 'archived' || !!planId)
  const byDate = new Map<string, DayPoint>()
  const one = planId ? data.plans.find((p) => p.id === planId) : undefined
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const a = activeOn(plans, d, today)
    byDate.set(d, { date: d, plannedMin: 0, doneMin: 0, actualMin: 0, capacityMin: one ? dayCapacity(one, d).min : undefined, scheduled: 0, completed: 0, active: a.active, blocked: a.blocked })
  }
  for (const t of planned) {
    const p = byDate.get(t.date)
    if (p && t.status !== 'skipped') { p.plannedMin += t.estimateMin; p.scheduled += 1 }
  }
  for (const t of worked) {
    const p = byDate.get(doneOn(t))
    if (!p) continue
    p.doneMin += Math.min(t.doneMin, t.estimateMin)
    if (t.status === 'done') p.completed += 1
  }
  for (const s of data.sessions) {
    if (planId && s.planId !== planId) continue
    const p = byDate.get(s.date)
    if (p) p.actualMin += s.minutes
  }
  return [...byDate.values()]
}

export interface WeekPoint {
  weekStart: string
  plannedMin: number
  doneMin: number
  actualMin: number
  scheduled: number
  completed: number
}

export function weekSeries(days: DayPoint[]): WeekPoint[] {
  const m = new Map<string, WeekPoint>()
  for (const d of days) {
    const k = weekStart(d.date)
    const w = m.get(k) ?? { weekStart: k, plannedMin: 0, doneMin: 0, actualMin: 0, scheduled: 0, completed: 0 }
    w.plannedMin += d.plannedMin
    w.doneMin += d.doneMin
    w.actualMin += d.actualMin
    w.scheduled += d.scheduled
    w.completed += d.completed
    m.set(k, w)
  }
  return [...m.values()].sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1))
}

/** Study consistency: of the active study days so far (breaks, pauses and rest days left out), how many had work or study time recorded. */
export function consistency(days: DayPoint[], today = todayKey()): { activeDays: number; studiedDays: number; pct: number } {
  const past = days.filter((d) => d.active && (d.date < today || d.actualMin > 0 || d.doneMin > 0))
  const studied = past.filter((d) => d.actualMin > 0 || d.doneMin > 0).length
  return { activeDays: past.length, studiedDays: studied, pct: past.length ? Math.round((studied / past.length) * 100) : 0 }
}

/**
 * Unfinished workload carried at the start of each day: planned before that day and not yet completed by then.
 * Paused days and skipped tasks are left out.
 */
export function backlogSeries(data: AppData, from: string, to: string, planId?: ID, today = todayKey()): { date: string; min: number }[] {
  const plans = new Map(data.plans.map((p) => [p.id, p]))
  const list = plannedTasks(data, planId).filter((t) => t.status !== 'skipped' && !(t.planId && isPausedOn(plans.get(t.planId)!, t.date, today)))
  const out: { date: string; min: number }[] = []
  for (let d = from; d <= to && d <= today; d = addDays(d, 1)) {
    let min = 0
    for (const t of list) {
      if (t.date >= d) continue
      const doneBefore = t.doneMin > 0 && doneOn(t) < d ? Math.min(t.doneMin, t.estimateMin) : 0
      min += t.estimateMin - doneBefore
    }
    out.push({ date: d, min })
  }
  return out
}

export interface Projection {
  date?: string
  basis: string
}

/** Expected completion: a plan's projection, or for everything, the pace of the last four weeks. */
export function projection(data: AppData, planId?: ID, today = todayKey()): Projection {
  if (planId) {
    const p = data.plans.find((x) => x.id === planId)
    if (!p) return { basis: '' }
    const perf = performance(p, data.planTasks, today)
    if (perf.remainingMin <= 0) return { date: perf.projectedEnd, basis: 'All planned work is done' }
    return perf.currentAvgMin > 0 ? { date: perf.projectedEnd, basis: `At your pace so far in this plan (${Math.round(perf.currentAvgMin)} min a study day)` } : { date: perf.scheduledEnd, basis: 'Where the schedule ends; there is no pace to go by yet' }
  }
  const t = totals(workItems(data))
  if (t.remainingMin <= 0) return { basis: 'All workload is done' }
  const from = addDays(today, -27)
  const done = workedTasks(data).filter((x) => doneOn(x) >= from && doneOn(x) <= today).reduce((n, x) => n + Math.min(x.doneMin, x.estimateMin) / (x.scale ?? 1), 0)
  if (done <= 0) return { basis: 'No work recorded in the last four weeks to project from' }
  const days = Math.ceil(t.remainingMin / (done / 28))
  return { date: addDays(today, days), basis: `At the pace of the last four weeks (${Math.round(done / 28)} min of workload a day)` }
}

export interface KindRow {
  kind: ActivityKind
  totalMin: number
  doneMin: number
  remainingMin: number
  pct: number
  actualMin: number
}

/** Workload and study time by activity type. Study time not tied to a task is counted separately. */
export function kindRows(data: AppData, opts: { items?: WorkItem[]; planId?: ID } = {}): { rows: KindRow[]; unassignedMin: number } {
  const items = opts.items ?? workItems(data)
  const g = groupTotals(items, 'kind')
  const taskKind = new Map(data.planTasks.map((t) => [t.id, t.kind]))
  const actual = new Map<ActivityKind, number>()
  let unassignedMin = 0
  for (const s of data.sessions) {
    if (opts.planId && s.planId !== opts.planId) continue
    const k = s.taskId ? taskKind.get(s.taskId) : undefined
    if (k) actual.set(k, (actual.get(k) ?? 0) + s.minutes)
    else unassignedMin += s.minutes
  }
  const rows = KINDS.map((kind) => {
    const v = g.get(kind)
    return { kind, totalMin: v?.estimateMin ?? 0, doneMin: v?.doneMin ?? 0, remainingMin: v?.remainingMin ?? 0, pct: v?.pct ?? 0, actualMin: actual.get(kind) ?? 0 }
  }).filter((r) => r.totalMin > 0 || r.actualMin > 0)
  return { rows, unassignedMin }
}

export interface TopicTimeRow {
  topicId: ID
  subjectId: SubjectId
  title: string
  originalMin: number
  currentMin: number
  /** Study time recorded on the topic (timer or by hand), and in how many sessions. */
  actualMin: number
  sessions: number
  completed: boolean
}

/** Estimates against the actual time recorded per topic, for topics with any recorded time. */
export function topicTimeRows(data: AppData): TopicTimeRow[] {
  const idx = buildIndex(data.syllabi)
  const by = new Map<ID, { min: number; n: number }>()
  for (const s of data.sessions) if (s.topicId) {
    const v = by.get(s.topicId) ?? { min: 0, n: 0 }
    v.min += s.minutes
    v.n += 1
    by.set(s.topicId, v)
  }
  const rows: TopicTimeRow[] = []
  for (const [topicId, v] of by) {
    const e = idx.byTopic.get(topicId)
    if (!e) continue
    const meta = data.topicMeta[topicId]
    rows.push({
      topicId, subjectId: e.subjectId, title: topicName(e.topic), originalMin: originalTopicEstimate(meta, e.topic), currentMin: topicEstimate(meta, e.topic),
      actualMin: v.min, sessions: v.n, completed: data.progress[topicId]?.status === 'completed',
    })
  }
  return rows.sort((a, b) => b.actualMin - a.actualMin)
}

/** Days from `from` to `to` inclusive. */
export function spanDays(from: string, to: string): number {
  return diffDays(to, from) + 1
}
