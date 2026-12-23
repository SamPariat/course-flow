/**
 * Plan figures, all derived (never stored): workload totals, per-day and per-week planned / completed / actual time,
 * missed days, and schedule performance. Progress is measured in estimated workload hours completed,
 * kept apart from the actual time spent (sessions).
 */
import type { AppData, ID, Pause, PlanTask, StudyPlan, StudySession, SubjectId } from '../types/models'
import { addDays, diffDays, todayKey, weekStart } from './dates'
import { baseDay, inRange } from './schedule'

export function currentTasks(plan: StudyPlan, tasks: PlanTask[]): PlanTask[] {
  return tasks.filter((t) => t.planId === plan.id && t.versionId === plan.versionId && t.status !== 'skipped')
}

export function versionTasks(plan: StudyPlan, tasks: PlanTask[], versionId: ID): PlanTask[] {
  return tasks.filter((t) => t.planId === plan.id && t.versionId === versionId)
}

export function baselineMin(plan: StudyPlan): number {
  const v = plan.versions.find((x) => x.id === plan.versionId)
  return v ? Object.values(v.baseline).reduce((n, m) => n + m, 0) : 0
}

export interface PlanTotals {
  totalMin: number
  doneMin: number
  remainingMin: number
  pct: number
  tasks: number
  doneTasks: number
}

/** Workload of the plan's current version: work carried over plus the work scheduled; completion by estimated minutes. */
export function planTotals(plan: StudyPlan, tasks: PlanTask[]): PlanTotals {
  const list = currentTasks(plan, tasks)
  const base = baselineMin(plan)
  const est = list.reduce((n, t) => n + t.estimateMin, 0)
  const done = list.reduce((n, t) => n + Math.min(t.doneMin, t.estimateMin), 0)
  const totalMin = base + est
  const doneMin = base + done
  return { totalMin, doneMin, remainingMin: Math.max(0, totalMin - doneMin), pct: totalMin ? Math.round((doneMin / totalMin) * 100) : 0, tasks: list.length, doneTasks: list.filter((t) => t.status === 'done').length }
}

/** Whether a date falls in a pause. A pause not yet resumed covers every day up to today while the plan is paused. */
export function isPausedOn(plan: Pick<StudyPlan, 'pauses' | 'status'>, date: string, today = todayKey()): boolean {
  return plan.pauses.some((p) => {
    if (p.resumedOn) return inRange(date, p.start, addDays(p.resumedOn, -1))
    const end = plan.status === 'paused' && p.end !== undefined && p.end < today ? today : p.end
    return inRange(date, p.start, end)
  })
}

export function openPause(plan: StudyPlan): Pause | undefined {
  return plan.pauses.find((p) => !p.resumedOn && (p.end === undefined || p.end >= todayKey()))
}

export function dayCapacity(plan: StudyPlan, date: string): { min: number; state: ReturnType<typeof baseDay>['state'] } {
  return baseDay(date, plan.availability, plan.breaks, plan.pauses)
}

/** The local day a task's work was recorded (completed, or last partly done); its scheduled day for older records. */
export function doneOn(t: PlanTask): string {
  return t.completedAt ? localDate(t.completedAt) : t.date
}

export interface DayFigures {
  date: string
  plannedMin: number
  doneMin: number
  actualMin: number
  capacityMin: number
  state: 'study' | 'rest' | 'break' | 'paused' | 'buffer' | 'past'
  tasks: number
  doneTasks: number
  /** Before today, scheduled work, nothing done, not a break or pause. */
  missed: boolean
  partial: boolean
  rescheduled: number
}

function localDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Planned (scheduled), completed (estimated workload) and actual (time studied) per date. */
export function dayFigures(plan: StudyPlan, tasks: PlanTask[], sessions: StudySession[], from: string, to: string, today = todayKey()): DayFigures[] {
  const list = currentTasks(plan, tasks)
  const out: DayFigures[] = []
  const byDate = new Map<string, PlanTask[]>()
  for (const t of list) {
    const a = byDate.get(t.date)
    if (a) a.push(t)
    else byDate.set(t.date, [t])
  }
  const doneBy = new Map<string, number>()
  for (const t of list) if (t.doneMin > 0) {
    const d = doneOn(t)
    doneBy.set(d, (doneBy.get(d) ?? 0) + Math.min(t.doneMin, t.estimateMin))
  }
  const actualBy = new Map<string, number>()
  for (const s of sessions) if (s.planId === plan.id) actualBy.set(s.date, (actualBy.get(s.date) ?? 0) + s.minutes)
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const ts = byDate.get(d) ?? []
    const cap = dayCapacity(plan, d)
    const plannedMin = ts.reduce((n, t) => n + t.estimateMin, 0)
    const doneMin = doneBy.get(d) ?? 0
    const doneTasks = ts.filter((t) => t.status === 'done').length
    const onDay = ts.some((t) => t.doneMin > 0) || doneMin > 0 || (actualBy.get(d) ?? 0) > 0
    const blocked = cap.state === 'break' || cap.state === 'paused'
    const missed = d < today && !blocked && ts.length > 0 && !onDay && ts.some((t) => t.status !== 'done')
    out.push({
      date: d, plannedMin, doneMin, actualMin: actualBy.get(d) ?? 0, capacityMin: cap.min, state: cap.state, tasks: ts.length, doneTasks,
      missed, partial: d < today && !blocked && ts.length > 0 && onDay && ts.some((t) => t.status !== 'done'),
      rescheduled: ts.filter((t) => t.moves?.length).length,
    })
  }
  return out
}

/** Pending work dated before today, except on paused days (paused work never becomes overdue). */
export function overdueTasks(plan: StudyPlan, tasks: PlanTask[], today = todayKey()): PlanTask[] {
  return currentTasks(plan, tasks).filter((t) => t.date < today && (t.status === 'pending' || t.status === 'partial') && !isPausedOn(plan, t.date))
}

export type Performance = 'ahead' | 'on' | 'slightly' | 'significantly' | 'paused' | 'done' | 'not-started'

export const PERFORMANCE_LABEL: Record<Performance, string> = {
  ahead: 'Ahead of schedule', on: 'On schedule', slightly: 'Slightly behind', significantly: 'Significantly behind',
  paused: 'Paused', done: 'Completed', 'not-started': 'Not started yet',
}

export interface PerformanceInfo {
  status: Performance
  /** Workload that should be done by the end of yesterday (scheduled before today, outside pauses). */
  expectedMin: number
  doneMin: number
  remainingMin: number
  /** Study days elapsed (with availability, not breaks or pauses) and still to come until the deadline. */
  activeDaysElapsed: number
  daysLeft: number
  currentAvgMin: number
  requiredAvgMin: number
  extraWeeklyMin: number
  projectedEnd?: string
  /** Where the schedule currently ends (last scheduled task). */
  scheduledEnd?: string
  deadline: string
}

/** Schedule performance from completed workload, remaining workload, active study days and the time left to the deadline. */
export function performance(plan: StudyPlan, tasks: PlanTask[], today = todayKey()): PerformanceInfo {
  const list = currentTasks(plan, tasks)
  const totals = planTotals(plan, tasks)
  const deadline = plan.currentEnd
  const yesterday = addDays(today, -1)
  const start = plan.currentStart
  let activeDaysElapsed = 0
  for (let d = start; d <= yesterday && d <= deadline; d = addDays(d, 1)) if (dayCapacity(plan, d).min > 0) activeDaysElapsed++
  let daysLeft = 0
  for (let d = today < start ? start : today; d <= deadline; d = addDays(d, 1)) if (dayCapacity(plan, d).min > 0) daysLeft++
  const expectedMin = baselineMin(plan) + list.filter((t) => t.date < today && !isPausedOn(plan, t.date)).reduce((n, t) => n + t.estimateMin, 0)
  const doneMin = totals.doneMin
  const remainingMin = totals.remainingMin
  const doneInVersion = doneMin - baselineMin(plan)
  const currentAvgMin = activeDaysElapsed ? Math.round(doneInVersion / activeDaysElapsed) : 0
  const requiredAvgMin = daysLeft ? Math.round(remainingMin / daysLeft) : remainingMin
  const studyDaysPerWeek = plan.availability.weekdayMin.filter((m) => m > 0).length
  const extraWeeklyMin = Math.max(0, Math.round((requiredAvgMin - currentAvgMin) * studyDaysPerWeek))
  const scheduledEnd = list.length ? list.reduce((m, t) => (t.date > m ? t.date : m), list[0].date) : undefined

  let projectedEnd: string | undefined
  if (remainingMin <= 0) projectedEnd = list.filter((t) => t.completedAt).map((t) => localDate(t.completedAt!)).sort().pop() ?? today
  else if (currentAvgMin > 0) {
    let left = remainingMin
    let d = today
    for (let n = 0; n < 3 * 365 && left > 0; n++, d = addDays(d, 1)) if (dayCapacity(plan, d).min > 0) left -= currentAvgMin
    projectedEnd = addDays(d, -1)
  } else projectedEnd = scheduledEnd

  let status: Performance
  if (plan.status === 'paused' || isPausedOn(plan, today)) status = 'paused'
  else if (plan.status === 'completed' || (totals.totalMin > 0 && remainingMin <= 0)) status = 'done'
  else if (today < start || (expectedMin === 0 && doneInVersion === 0)) status = 'not-started'
  else {
    const gap = doneMin - expectedMin
    const dayOfWork = Math.max(30, requiredAvgMin || currentAvgMin || 60)
    if (gap > dayOfWork * 0.5) status = 'ahead'
    else if (gap >= -dayOfWork * 0.5) status = 'on'
    else if (gap >= -dayOfWork * 2 && (!scheduledEnd || scheduledEnd <= deadline)) status = 'slightly'
    else status = 'significantly'
  }
  return { status, expectedMin, doneMin, remainingMin, activeDaysElapsed, daysLeft, currentAvgMin, requiredAvgMin, extraWeeklyMin, projectedEnd, scheduledEnd, deadline }
}

export interface WeekFigures {
  weekStart: string
  weekEnd: string
  plannedMin: number
  doneMin: number
  actualMin: number
  capacityMin: number
  tasks: number
  doneTasks: number
  pct: number
  bySubject: Map<SubjectId, { plannedMin: number; doneMin: number }>
}

/** A seven-day week (Monday first) of the plan. */
export function weekFigures(plan: StudyPlan, tasks: PlanTask[], sessions: StudySession[], anyDay: string, today = todayKey()): WeekFigures {
  const ws = weekStart(anyDay)
  const we = addDays(ws, 6)
  const days = dayFigures(plan, tasks, sessions, ws, we, today)
  const list = currentTasks(plan, tasks).filter((t) => t.date >= ws && t.date <= we)
  const bySubject = new Map<SubjectId, { plannedMin: number; doneMin: number }>()
  for (const t of list) {
    const k = t.subjectId ?? 'other'
    const v = bySubject.get(k) ?? { plannedMin: 0, doneMin: 0 }
    v.plannedMin += t.estimateMin
    v.doneMin += Math.min(t.doneMin, t.estimateMin)
    bySubject.set(k, v)
  }
  const plannedMin = list.reduce((n, t) => n + t.estimateMin, 0)
  const doneMin = list.reduce((n, t) => n + Math.min(t.doneMin, t.estimateMin), 0)
  return {
    weekStart: ws, weekEnd: we, plannedMin, doneMin,
    actualMin: days.reduce((n, d) => n + d.actualMin, 0),
    capacityMin: days.reduce((n, d) => n + d.capacityMin, 0),
    tasks: list.length, doneTasks: list.filter((t) => t.status === 'done').length,
    pct: plannedMin ? Math.round((doneMin / plannedMin) * 100) : 0,
    bySubject,
  }
}

/** Day number within the plan (1-based) and its length. */
export function planDay(plan: StudyPlan, today = todayKey()): { day: number; of: number } {
  return { day: Math.max(0, diffDays(today, plan.currentStart) + 1), of: diffDays(plan.currentEnd, plan.currentStart) + 1 }
}

/** Plans to show as current: active or paused, newest first. */
export function livePlans(data: Pick<AppData, 'plans'>): StudyPlan[] {
  return data.plans.filter((p) => p.status === 'active' || p.status === 'paused').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}
