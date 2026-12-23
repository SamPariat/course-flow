/**
 * Weekly reviews and calibration. A review looks back at one week (Monday to Sunday) of a plan and suggests changes;
 * every suggestion waits for your approval. Approving a calibration records a new estimate (or planning pace) and
 * keeps the original in the history.
 */
import type { ActivityKind, ID, PlanTask, ReviewSuggestion, StudyPlan, WeeklyReview, WeekStats } from '../types/models'
import { getState, setSlice } from './store'
import { setTopicEstimate } from './actions'
import { applyMoveOverdue, logMissed, nextStudyDay, replan } from './planActions'
import { calibration } from '../lib/calibration'
import { currentTasks, dayCapacity, dayFigures, doneOn, isPausedOn, performance, PERFORMANCE_LABEL } from '../lib/planStats'
import { KIND_LABEL } from '../lib/workload'
import { fmtH } from '../lib/duration'
import { addDays, dateKeyOfIso, fmtDay, fromDateKey, nowIso, todayKey, weekStart } from '../lib/dates'
import { subjectById } from '../data/subjects'
import { uid } from '../lib/id'

const WEEKDAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
const r15 = (n: number) => Math.round(n / 15) * 15

/* ------------------------------------------------------------- calibration */

export function approveKindPace(kind: ActivityKind, factor: number, samples: number): void {
  setSlice('calibration', (c) => {
    const cur = c[kind] ?? { factor: 1, history: [] }
    return { ...c, [kind]: { ...cur, factor, history: [...cur.history, { factor, at: nowIso(), samples }], dismissed: undefined } }
  })
}

/** Back to planning at the estimate itself (the history keeps the earlier pace). */
export function resetKindPace(kind: ActivityKind): void {
  setSlice('calibration', (c) => {
    const cur = c[kind]
    if (!cur || cur.factor === 1) return c
    return { ...c, [kind]: { ...cur, factor: 1, history: [...cur.history, { factor: 1, at: nowIso(), samples: cur.history.at(-1)?.samples ?? 0 }] } }
  })
}

export function dismissKindPace(kind: ActivityKind, samples: number): void {
  setSlice('calibration', (c) => ({ ...c, [kind]: { ...(c[kind] ?? { factor: 1, history: [] }), dismissed: { at: nowIso(), samples } } }))
}

export function approveTopicEstimate(topicId: ID, min: number, samples: number): void {
  setTopicEstimate(topicId, min, `Calibrated from your actual time (${samples} timed sessions)`)
  setSlice('topicMeta', (m) => (m[topicId]?.calibrationDismissed ? { ...m, [topicId]: { ...m[topicId], calibrationDismissed: undefined } } : m))
}

export function dismissTopicEstimate(topicId: ID, samples: number): void {
  setSlice('topicMeta', (m) => ({ ...m, [topicId]: { ...(m[topicId] ?? { estimates: [] }), calibrationDismissed: { at: nowIso(), samples } } }))
}

/* ----------------------------------------------------------- weekly reviews */

const isOpen = (t: PlanTask) => t.status === 'pending' || t.status === 'partial'

/**
 * One week of a plan. Planned: work scheduled in the week, plus work planned for it and moved later.
 * Done: workload completed during the week (by the day it was recorded, so work done ahead counts too).
 * Study time: sessions recorded in the week.
 */
export function weekStats(plan: StudyPlan, ws: string, today = todayKey()): WeekStats {
  const s = getState()
  const we = addDays(ws, 6)
  const list = currentTasks(plan, s.planTasks)
  const inWeek = list.filter((t) => t.date >= ws && t.date <= we)
  const movedOut = list.filter((t) => t.originalDate >= ws && t.originalDate <= we && t.date > we)
  const doneHere = list.filter((t) => t.doneMin > 0 && doneOn(t) >= ws && doneOn(t) <= we)
  const sessions = s.sessions.filter((x) => x.planId === plan.id && x.date >= ws && x.date <= we)
  const bySubject: WeekStats['bySubject'] = {}
  const row = (k?: string) => (bySubject[k ?? 'other'] ??= { plannedMin: 0, doneMin: 0, actualMin: 0 })
  for (const t of [...inWeek, ...movedOut]) row(t.subjectId).plannedMin += t.estimateMin
  for (const t of doneHere) row(t.subjectId).doneMin += Math.min(t.doneMin, t.estimateMin)
  for (const x of sessions) row(x.subjectId).actualMin += x.minutes
  const byDay: WeekStats['byDay'] = {}
  for (const d of dayFigures(plan, s.planTasks, s.sessions, ws, we, today)) byDay[d.date] = { plannedMin: d.plannedMin, doneMin: d.doneMin, actualMin: d.actualMin, capacityMin: d.capacityMin }
  return {
    plannedMin: [...inWeek, ...movedOut].reduce((n, t) => n + t.estimateMin, 0),
    doneMin: doneHere.reduce((n, t) => n + Math.min(t.doneMin, t.estimateMin), 0),
    actualMin: sessions.reduce((n, x) => n + x.minutes, 0),
    plannedTasks: inWeek.length + movedOut.length,
    doneTasks: doneHere.filter((t) => t.status === 'done').length,
    incompleteTasks: inWeek.filter((t) => isOpen(t) && t.date < today).length,
    movedOutTasks: movedOut.length,
    movedInTasks: inWeek.filter((t) => t.originalDate < ws).length,
    aheadMin: doneHere.filter((t) => t.date > we).reduce((n, t) => n + Math.min(t.doneMin, t.estimateMin), 0),
    bySubject,
    byDay,
  }
}

/** Unfinished work of the week: scheduled before today and still open, outside pauses. */
export function unfinishedInWeek(plan: StudyPlan, ws: string, today = todayKey()): PlanTask[] {
  const we = addDays(ws, 6)
  return currentTasks(plan, getState().planTasks).filter((t) => t.date >= ws && t.date <= we && t.date < today && isOpen(t) && !isPausedOn(plan, t.date, today))
}

/** Where unfinished work goes: the coming week, from the day after the reviewed week (or today, if that has passed). */
export function moveTargetStart(ws: string, today = todayKey()): string {
  const after = addDays(ws, 7)
  return after > today ? after : today
}

/** The study days unfinished work moves to (the next seven, within the plan when it still has days left), with each one's free time. */
export function moveTargets(plan: StudyPlan, ws: string, today = todayKey()): { days: string[]; free: Map<string, number> } {
  const tasks = currentTasks(plan, getState().planTasks)
  const days: string[] = []
  for (let d = nextStudyDay(plan, moveTargetStart(ws, today)), n = 0; days.length < 7 && n < 60; d = nextStudyDay(plan, addDays(d, 1)), n++) days.push(d)
  const inPlan = days.filter((d) => d <= plan.currentEnd)
  const target = inPlan.length ? inPlan : days.slice(0, 1)
  const free = new Map(target.map((d) => [d, dayCapacity(plan, d).min - tasks.filter((t) => t.date === d && isOpen(t)).reduce((m, t) => m + t.estimateMin - t.doneMin, 0)]))
  return { days: target, free }
}

export interface ReviewDraft {
  stats: WeekStats
  findings: string[]
  suggestions: ReviewSuggestion[]
  missedDays: string[]
  overDays: string[]
}

/** Findings and suggested changes for one week. Nothing is changed here. */
export function draftReview(plan: StudyPlan, ws: string, today = todayKey()): ReviewDraft {
  const s = getState()
  const we = addDays(ws, 6)
  const stats = weekStats(plan, ws, today)
  const findings: string[] = []
  const suggestions: ReviewSuggestion[] = []
  const days = dayFigures(plan, s.planTasks, s.sessions, ws, we, today)
  const missedDays = days.filter((d) => d.missed).map((d) => d.date)
  const overDays = days.filter((d) => d.state !== 'break' && d.state !== 'paused' && d.plannedMin > d.capacityMin).map((d) => d.date)

  const pct = stats.plannedMin ? Math.round((stats.doneMin / stats.plannedMin) * 100) : 0
  findings.push(stats.plannedMin
    ? `Done ${fmtH(stats.doneMin)} of the ${fmtH(stats.plannedMin)} planned (${pct}%), with ${fmtH(stats.actualMin)} of study time recorded.`
    : `Nothing was planned for this week. ${stats.doneMin ? `${fmtH(stats.doneMin)} of work was done, ` : ''}${fmtH(stats.actualMin)} of study time recorded.`)
  if (stats.aheadMin) findings.push(`${fmtH(stats.aheadMin)} of that was work planned for later weeks.`)
  for (const [sid, v] of Object.entries(stats.bySubject)) {
    if (v.plannedMin >= 30 && v.doneMin < v.plannedMin * 0.7) findings.push(`${subjectById(sid)?.name ?? 'Tasks without a subject'}: ${fmtH(v.doneMin)} of ${fmtH(v.plannedMin)} done.`)
  }
  if (missedDays.length) findings.push(`No work recorded on ${missedDays.length === 1 ? 'a planned day' : `${missedDays.length} planned days`}: ${missedDays.map(fmtDay).join(', ')}.`)
  if (overDays.length) findings.push(`More work planned than time available on ${overDays.map(fmtDay).join(', ')}.`)
  if (stats.movedOutTasks) findings.push(`${stats.movedOutTasks} ${stats.movedOutTasks === 1 ? 'task was' : 'tasks were'} moved to a later week.`)
  if (stats.movedInTasks) findings.push(`${stats.movedInTasks} ${stats.movedInTasks === 1 ? 'task was' : 'tasks were'} carried in from earlier weeks.`)
  const perf = performance(plan, s.planTasks, today)
  if (plan.status === 'active' && perf.status !== 'not-started') findings.push(`The plan is ${PERFORMANCE_LABEL[perf.status].toLowerCase()} overall.`)
  if (plan.status === 'active' && perf.remainingMin > 0 && perf.projectedEnd && perf.projectedEnd > plan.currentEnd) {
    findings.push(`At your current pace the remaining work runs to ${fmtDay(perf.projectedEnd)}, after the deadline of ${fmtDay(plan.currentEnd)}. You can change the deadline from the plan's menu.`)
  }

  if (plan.status === 'active') {
    // 1. Unfinished work of this week into the coming week.
    const open = unfinishedInWeek(plan, ws, today)
    if (open.length) {
      const left = open.reduce((n, t) => n + t.estimateMin - t.doneMin, 0)
      const free = [...moveTargets(plan, ws, today).free.values()].reduce((n, m) => n + Math.max(0, m), 0)
      const fit = left <= free ? `It has ${fmtH(free)} of free time.` : `It has only ${fmtH(free)} of free time, so some days will have more work than time; re-planning instead can move work past the deadline.`
      suggestions.push({ id: uid('sg-'), kind: 'move-incomplete', status: 'open',
        text: `Move the ${open.length} unfinished ${open.length === 1 ? 'task' : 'tasks'} (${fmtH(left)}) into the coming week, from ${fmtDay(moveTargetStart(ws, today))}, each to the day with the most free time. ${fit}`,
        data: { taskIds: open.map((t) => t.id), weekStart: ws } })
    }

    // 2. A weekday that keeps getting much less done than planned, over the last four weeks.
    const past = dayFigures(plan, s.planTasks, s.sessions, addDays(ws, -21), we, today).filter((d) => d.date < today && d.state === 'study' && d.plannedMin > 0)
    const dow = new Map<number, { planned: number; done: number; n: number }>()
    for (const d of past) {
      const k = fromDateKey(d.date).getDay()
      const v = dow.get(k) ?? { planned: 0, done: 0, n: 0 }
      v.planned += d.plannedMin
      v.done += d.doneMin
      v.n += 1
      dow.set(k, v)
    }
    for (const [k, v] of [...dow].sort((a, b) => a[0] - b[0])) {
      const cap = plan.availability.weekdayMin[k]
      const to = Math.max(30, r15(v.done / v.n))
      if (v.n >= 2 && v.done < v.planned * 0.5 && to < cap) {
        suggestions.push({ id: uid('sg-'), kind: 'lighten-day', status: 'open',
          text: `On ${WEEKDAY_PLURAL[k]} you did ${fmtH(v.done)} of ${fmtH(v.planned)} planned over the last ${v.n}. Plan ${fmtH(to)} on ${WEEKDAY_PLURAL[k]} instead of ${fmtH(cap)}, and re-plan the remaining work from today?`,
          data: { weekday: k, min: to } })
      }
    }

    // 3. Behind, and the remaining work no longer fits the time left before the deadline: more time on each study day.
    if (perf.status === 'slightly' || perf.status === 'significantly') {
      const study = plan.availability.weekdayMin.filter((m) => m > 0)
      const avgCap = study.length ? study.reduce((n, m) => n + m, 0) / study.length : 0
      const per = Math.ceil((perf.requiredAvgMin - avgCap) / 15) * 15
      if (perf.daysLeft >= 2 && per >= 15 && per <= 240) {
        suggestions.push({ id: uid('sg-'), kind: 'add-time', status: 'open',
          text: `The remaining ${fmtH(perf.remainingMin)} needs about ${fmtH(perf.requiredAvgMin)} on each of the ${perf.daysLeft} study days left. Add ${fmtH(per)} to each study day and re-plan the remaining work from today?`,
          data: { min: per } })
      }
    }
  }

  // 4. Estimates that keep being off (from every finished, timed task so far).
  const cal = calibration(s)
  for (const r of cal.topics.filter((x) => x.suggest).slice(0, 3)) {
    suggestions.push({ id: uid('sg-'), kind: 'topic-estimate', status: 'open',
      text: `"${r.title}" took ${fmtH(r.actualMin)} against ${fmtH(r.plannedMin)} planned, over ${r.samples} sessions. Change its reading estimate from ${fmtH(r.current)} to ${fmtH(r.suggested)}? Used for new plans and re-planning; the current estimate stays in its history.`,
      data: { topicId: r.topicId, min: r.suggested, samples: r.samples } })
  }
  for (const r of cal.kinds.filter((x) => x.suggest)) {
    suggestions.push({ id: uid('sg-'), kind: 'kind-pace', status: 'open',
      text: `${KIND_LABEL[r.kind]} take ${Math.round(r.ratio * 100)}% of their planned time (${r.samples} timed tasks). Plan ${KIND_LABEL[r.kind].toLowerCase()} at ${Math.round(r.suggested * 100)}% of their estimates from now on? The estimates themselves stay as they are.`,
      data: { kind: r.kind, factor: r.suggested, samples: r.samples } })
  }

  const next = Array.from({ length: 7 }, (_, i) => addDays(we, i + 1))
  const tasks = currentTasks(plan, s.planTasks)
  const free = next.reduce((n, d) => n + Math.max(0, dayCapacity(plan, d).min - tasks.filter((t) => t.date === d && isOpen(t)).reduce((m, t) => m + t.estimateMin - t.doneMin, 0)), 0)
  if (plan.status === 'active' && we >= addDays(today, -7)) findings.push(`The following week has ${fmtH(free)} of unplanned study time.`)
  return { stats, findings, suggestions, missedDays, overDays }
}

/** What a suggestion is about, so a repeated review does not list it twice. */
export function suggestionKey(sg: ReviewSuggestion): string {
  const d = sg.data
  return `${sg.kind}:${(d.topicId as string) ?? (d.kind as string) ?? (d.weekday as number) ?? ''}`
}

/** Saves the review of a week (one per plan and week). Earlier applied and dismissed suggestions are kept. */
export function saveReview(plan: StudyPlan, ws: string, draft: Pick<WeeklyReview, 'stats' | 'findings' | 'suggestions'>): WeeklyReview {
  const existing = getState().reviews.find((r) => r.planId === plan.id && r.weekStart === ws)
  const decided = (existing?.suggestions ?? []).filter((x) => x.status !== 'open')
  const seen = new Set(decided.map(suggestionKey))
  const suggestions = [...decided, ...draft.suggestions.filter((x) => x.status !== 'open' ? !decided.some((d) => d.id === x.id) : !seen.has(suggestionKey(x)))]
  const rec: WeeklyReview = { id: existing?.id ?? uid('rev-'), planId: plan.id, weekStart: ws, weekEnd: addDays(ws, 6), createdAt: nowIso(), stats: draft.stats, findings: draft.findings, suggestions }
  setSlice('reviews', (l) => (existing ? l.map((r) => (r.id === rec.id ? rec : r)) : [...l, rec]))
  return rec
}

export function setSuggestionStatus(reviewId: ID, suggestionId: ID, status: ReviewSuggestion['status']): void {
  setSlice('reviews', (l) => l.map((r) => (r.id === reviewId ? { ...r, suggestions: r.suggestions.map((x) => (x.id === suggestionId ? { ...x, status } : x)) } : r)))
}

export function deleteReview(reviewId: ID): void {
  setSlice('reviews', (l) => l.filter((r) => r.id !== reviewId))
}

/** Whether a suggestion can still be applied (the plan may have changed since the review). */
export function stillApplicable(plan: StudyPlan, sg: ReviewSuggestion): boolean {
  if (sg.status !== 'open') return false
  if (sg.kind === 'move-incomplete') {
    // Still applies while any of the tasks is unfinished and still in the reviewed week.
    const ids = new Set(sg.data.taskIds as string[])
    const ws = sg.data.weekStart as string | undefined
    return plan.status === 'active' && getState().planTasks.some((t) => ids.has(t.id) && t.planId === plan.id && isOpen(t) && (!ws || t.date <= addDays(ws, 6)))
  }
  if (sg.kind === 'lighten-day' || sg.kind === 'add-time') return plan.status === 'active'
  return true
}

/** Applies one approved suggestion. */
export function applySuggestion(plan: StudyPlan, sg: ReviewSuggestion, ws: string, today = todayKey()): void {
  const s = getState()
  if (sg.kind === 'move-incomplete') {
    const ids = new Set(sg.data.taskIds as string[])
    const list = currentTasks(plan, s.planTasks).filter((t) => ids.has(t.id) && isOpen(t))
    const { days: target, free } = moveTargets(plan, ws, today)
    const moves = [...list].sort((a, b) => b.estimateMin - b.doneMin - (a.estimateMin - a.doneMin)).map((t) => {
      const best = target.reduce((a, b) => ((free.get(b) ?? 0) > (free.get(a) ?? 0) ? b : a), target[0])
      free.set(best, (free.get(best) ?? 0) - (t.estimateMin - t.doneMin))
      return { task: t, to: best }
    })
    logMissed(plan.id, list, 'weekly-review')
    applyMoveOverdue(plan.id, moves, `Weekly review of ${fmtDay(ws)}: moved into the coming week`)
  } else if (sg.kind === 'topic-estimate') {
    approveTopicEstimate(sg.data.topicId as string, sg.data.min as number, sg.data.samples as number)
  } else if (sg.kind === 'kind-pace') {
    approveKindPace(sg.data.kind as ActivityKind, sg.data.factor as number, sg.data.samples as number)
  } else if (sg.kind === 'lighten-day' || sg.kind === 'add-time') {
    const weekdayMin = [...plan.availability.weekdayMin]
    if (sg.kind === 'lighten-day') weekdayMin[sg.data.weekday as number] = sg.data.min as number
    else for (let i = 0; i < 7; i++) if (weekdayMin[i] > 0) weekdayMin[i] += sg.data.min as number
    const maxDailyMin = plan.availability.maxDailyMin ? Math.max(plan.availability.maxDailyMin, ...weekdayMin) : undefined
    setSlice('plans', (l) => l.map((p) => (p.id === plan.id ? { ...p, availability: { ...p.availability, weekdayMin, maxDailyMin }, updatedAt: nowIso() } : p)))
    replan(plan.id, { from: today })
  }
}

/** Every week the plan covers so far, newest first (Monday dates). */
export function planWeeks(plan: StudyPlan, today = todayKey()): string[] {
  const first = weekStart([plan.originalStart, plan.currentStart, plan.actualStart ?? plan.currentStart].sort()[0])
  const endDay = plan.status === 'completed' && plan.completedAt ? dateKeyOfIso(plan.completedAt) : plan.currentEnd < today ? plan.currentEnd : today
  const last = weekStart(endDay) < first ? first : weekStart(endDay)
  const out: string[] = []
  for (let w = last; w >= first && out.length < 160; w = addDays(w, -7)) out.push(w)
  return out
}

/** The week to review by default: the last full week, or the current week on its last day or when it is the plan's only week. */
export function defaultReviewWeek(plan: StudyPlan, today = todayKey()): string {
  const weeks = planWeeks(plan, today)
  const thisWeek = weekStart(today)
  if (weeks[0] !== thisWeek) return weeks[0]
  if (fromDateKey(today).getDay() === 0 || weeks.length === 1) return thisWeek
  return weeks[1]
}
