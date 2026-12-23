/**
 * Study plans: creating them from a confirmed simulation, re-planning, task updates, pause and resume,
 * breaks, missed work, restart and continue, duplication and archiving.
 * Plans are independent: every change here touches one plan's records only (its tasks carry its id and version).
 * Completing work updates progress records; it never deletes a resource or a topic.
 */
import type {
  AppData, Availability, BreakMode, ID, MissedDayRecord, PlanScope, PlanTask, PlanVersion, ResumeMode, SchedulePrefs, StudyPlan, SubjectId, TaskMove, VersionReason,
} from '../types/models'
import { getState, setSlice } from './store'
import { addItemProgress, itemEstimate, logActivity, markRevised } from './actions'
import { planningFactor, planningItems, type WorkItem } from '../lib/workload'
import { baseDay, endFor, minutesByDate, simulate, type SchedItem, type SimResult } from '../lib/schedule'
import { currentTasks, isPausedOn, openPause } from '../lib/planStats'
import { uid } from '../lib/id'
import { addDays, diffDays, fromDateKey, nowIso, todayKey } from '../lib/dates'

export const DURATION_PRESETS = [7, 15, 30, 45] as const

export const DEFAULT_AVAILABILITY: Availability = {
  // Sunday first: 2 h at weekends, 3 h on weekdays. Change it per plan.
  weekdayMin: [120, 180, 180, 180, 180, 180, 120],
  sessionMin: 60,
  bufferDays: 0,
}

export const DEFAULT_SCHEDULE_PREFS: SchedulePrefs = {
  alternateSubjects: true,
  respectDependencies: true,
  priorityFirst: true,
  difficultyOrder: 'none',
  // Spaced revision is optional: switched on per plan under scheduling preferences.
  revision: { enabled: false, intervals: [1, 7], sharePct: 20 },
}

export interface PlanConfig {
  name: string
  scope: PlanScope
  start: string
  durationDays: number
  availability: Availability
  prefs: SchedulePrefs
}

const round5 = (n: number) => Math.round(n / 5) * 5

/* ------------------------------------------------------------- workload in a plan */

/** The subjects a plan covers: chosen directly, or through questions from one of their books (book ids are subject-key). */
export function scopeSubjects(scope: PlanScope): SubjectId[] {
  const out = new Set<SubjectId>(Object.keys(scope.subjects))
  for (const id of Object.keys(scope.books ?? {})) out.add(id.slice(0, id.lastIndexOf('-')))
  return [...out]
}

/** The workload items a scope covers, each counted once. */
export function itemsInScope(data: AppData, scope: PlanScope): WorkItem[] {
  return planningItems(data).filter((i) => {
    if (i.book) {
      // Book questions come in only when their book is chosen for this plan.
      const pick = scope.books?.[i.book.bookId]
      return !!pick && (pick === 'all' || i.book.inSyllabus) && !scope.exclude?.includes(i.key)
    }
    const sel = scope.subjects[i.subjectId]
    if (sel === undefined) return false
    if (sel !== 'all' && !(i.topicId && sel.includes(i.topicId))) return false
    if (!scope.kinds.includes(i.kind)) return false
    return !scope.exclude?.includes(i.key)
  })
}

/** Planning estimate: the item's estimate times the approved pace for its kind, in 5-minute steps. */
export function planningEstimate(data: AppData, i: WorkItem): number {
  return Math.max(5, round5(i.estimateMin * planningFactor(data, i.kind)))
}

function toSched(data: AppData, items: WorkItem[], remaining: (i: WorkItem, est: number) => number): SchedItem[] {
  const keysByTopic = new Map<ID, string[]>()
  for (const i of items) if (i.topicId) {
    const l = keysByTopic.get(i.topicId)
    if (l) l.push(i.key)
    else keysByTopic.set(i.topicId, [i.key])
  }
  return items.map((i) => {
    const est = planningEstimate(data, i)
    return {
      key: i.key, kind: i.kind, title: i.title, detail: i.detail, subjectId: i.subjectId, topicId: i.topicId, resourceId: i.resourceId,
      remainingMin: Math.max(0, round5(remaining(i, est))), totalMin: est, order: i.order, priority: i.priority, difficulty: i.difficulty,
      depsKeys: i.dependsOnTopics.flatMap((t) => keysByTopic.get(t) ?? []).filter((k) => k !== i.key),
    }
  })
}

/** Share of an item already completed anywhere (marked by hand or done in any plan). */
const globalShare = (i: WorkItem) => (i.estimateMin ? Math.min(1, i.doneMin / i.estimateMin) : 0)

/** Work each item already has in a plan version, in the item's own estimate minutes: done, plus still planned when `kept` says so. */
function coveredBase(v: PlanVersion | undefined, tasks: PlanTask[], kept?: (t: PlanTask) => boolean): Map<string, number> {
  const m = new Map<string, number>(Object.entries(v?.baselineBase ?? v?.baseline ?? {}))
  for (const t of tasks) if (t.itemKey) {
    const planned = Math.min(t.doneMin, t.estimateMin) + (kept?.(t) ? Math.max(0, t.estimateMin - t.doneMin) : 0)
    if (planned > 0) m.set(t.itemKey, (m.get(t.itemKey) ?? 0) + planned / (t.scale ?? 1))
  }
  return m
}

/** Planned minutes still needed for an item, at today's pace. Unless restarting, never more than what is left of it overall. */
function plannedLeft(i: WorkItem, est: number, covered: number, restart: boolean): number {
  const total = i.estimateMin > 0 ? i.estimateMin : est
  const per = i.estimateMin > 0 ? est / i.estimateMin : 1
  const left = Math.max(0, total - covered) * per
  return restart ? left : Math.min(left, est * (1 - globalShare(i)))
}

/** Preview of a new plan: nothing is saved. */
export function simulateNewPlan(data: AppData, cfg: PlanConfig, today = todayKey()): SimResult {
  const items = toSched(data, itemsInScope(data, cfg.scope), (i, est) => est * (1 - globalShare(i)))
  return simulate({ items, from: cfg.start, end: endFor(cfg.start, cfg.durationDays), availability: cfg.availability, prefs: cfg.prefs, today })
}

function tasksFrom(sim: SimResult, planId: ID, versionId: ID): PlanTask[] {
  const at = nowIso()
  const data = getState()
  const items = new Map(planningItems(data).map((i) => [i.key, i]))
  const scaleOf = (key: string) => {
    const i = items.get(key)
    if (!i || i.estimateMin <= 0) return undefined
    const sc = planningEstimate(data, i) / i.estimateMin
    return Math.abs(sc - 1) < 0.001 ? undefined : sc
  }
  return sim.sessions.map((s) => ({
    id: uid('k-'), planId, versionId, itemKey: s.key, title: s.title, detail: s.detail, subjectId: s.subjectId, topicId: s.topicId,
    resourceId: s.resourceId, kind: s.kind, date: s.date, originalDate: s.date, estimateMin: s.minutes, doneMin: 0, status: 'pending',
    part: s.part[1] > 1 ? s.part : undefined, scale: scaleOf(s.key), createdAt: at,
  }))
}

function newVersion(plan: Pick<StudyPlan, 'versions'>, reason: VersionReason, start: string, end: string, sim: SimResult | undefined, baseline: Record<string, number>, note?: string): PlanVersion {
  return {
    id: uid('ver-'), n: plan.versions.length + 1, createdAt: nowIso(), reason, start, end, baseline,
    plannedByDate: sim ? minutesByDate(sim.sessions) : {}, totalMin: (sim?.feasibility.totalMin ?? 0) + Object.values(baseline).reduce((n, m) => n + m, 0), note,
  }
}

/* ------------------------------------------------------------------ plans */

function patchPlan(id: ID, fn: (p: StudyPlan) => StudyPlan): void {
  setSlice('plans', (l) => l.map((p) => (p.id === id ? { ...fn(p), updatedAt: nowIso() } : p)))
}

export function getPlan(id: ID): StudyPlan | undefined {
  return getState().plans.find((p) => p.id === id)
}

/** Creates a plan from its configuration. Schedule records are written only now, after the preview is confirmed. */
export function createPlan(cfg: PlanConfig, opts: { draft?: boolean } = {}): ID {
  const data = getState()
  const id = uid('plan-')
  const end = endFor(cfg.start, cfg.durationDays)
  const sim = opts.draft ? undefined : simulateNewPlan(data, cfg)
  const v = newVersion({ versions: [] }, 'created', cfg.start, end, sim, {})
  const plan: StudyPlan = {
    id, name: cfg.name.trim() || 'Study plan', status: opts.draft ? 'draft' : 'active', createdAt: nowIso(), updatedAt: nowIso(),
    scope: cfg.scope, durationDays: cfg.durationDays, originalStart: cfg.start, originalEnd: end, currentStart: cfg.start, currentEnd: end,
    availability: cfg.availability, prefs: cfg.prefs, pauses: [], breaks: [], versions: [v], versionId: v.id,
  }
  setSlice('plans', (l) => [...l, plan])
  if (sim) setSlice('planTasks', (l) => [...l, ...tasksFrom(sim, id, v.id)])
  return id
}

export function configOf(p: StudyPlan): PlanConfig {
  return { name: p.name, scope: p.scope, start: p.currentStart, durationDays: diffDays(p.currentEnd, p.currentStart) + 1, availability: p.availability, prefs: p.prefs }
}

/** A draft becomes active: its schedule is generated now. */
export function activateDraft(id: ID, cfg?: PlanConfig): void {
  const p = getPlan(id)
  if (!p || p.status !== 'draft') return
  const c = cfg ?? configOf(p)
  const end = endFor(c.start, c.durationDays)
  const sim = simulateNewPlan(getState(), c)
  const v = { ...newVersion({ versions: [] }, 'created', c.start, end, sim, {}), id: p.versionId }
  patchPlan(id, (x) => ({
    ...x, name: c.name, scope: c.scope, availability: c.availability, prefs: c.prefs, durationDays: c.durationDays, status: 'active',
    originalStart: c.start, originalEnd: end, currentStart: c.start, currentEnd: end, versions: [v],
  }))
  setSlice('planTasks', (l) => [...l.filter((t) => t.planId !== id), ...tasksFrom(sim, id, v.id)])
}

/** Name, scope, availability and preferences. The schedule changes only when re-planned. */
export function updatePlanConfig(id: ID, patch: Partial<Pick<StudyPlan, 'name' | 'scope' | 'availability' | 'prefs'>>): void {
  patchPlan(id, (p) => ({ ...p, ...patch }))
}

export function renamePlan(id: ID, name: string): void {
  if (name.trim()) patchPlan(id, (p) => ({ ...p, name: name.trim() }))
}

export function archivePlan(id: ID): void {
  patchPlan(id, (p) => (p.status === 'archived' ? p : { ...p, archivedFrom: p.status, status: 'archived' }))
}

export function unarchivePlan(id: ID): void {
  patchPlan(id, (p) => (p.status !== 'archived' ? p : { ...p, status: p.archivedFrom && p.archivedFrom !== 'archived' ? p.archivedFrom : 'active', archivedFrom: undefined }))
}

/** Deletes a plan with its schedule and reviews. Study sessions stay in your history (no longer linked to it). */
export function deletePlan(id: ID): void {
  setSlice('plans', (l) => l.filter((p) => p.id !== id))
  setSlice('planTasks', (l) => l.filter((t) => t.planId !== id))
  setSlice('reviews', (l) => l.filter((r) => r.planId !== id))
  setSlice('missed', (l) => l.filter((r) => r.planId !== id))
  setSlice('sessions', (l) => l.map((s) => (s.planId === id ? { ...s, planId: undefined, taskId: undefined } : s)))
  setSlice('timer', (t) => (t && t.planId === id ? { ...t, planId: undefined, taskId: undefined } : t))
}

export interface DuplicateOptions {
  name: string
  start: string
  scope: boolean
  availability: boolean
  prefs: boolean
  duration: boolean
  /** Duration to use when not copying the original's. */
  durationDays: number
}

/** A new plan from another's configuration, with a fresh schedule and none of its progress. */
export function duplicatePlan(id: ID, o: DuplicateOptions): ID | undefined {
  const p = getPlan(id)
  if (!p) return undefined
  return createPlan({
    name: o.name,
    start: o.start,
    durationDays: o.duration ? p.durationDays : o.durationDays,
    scope: o.scope ? structuredClone(p.scope) : { subjects: {}, kinds: p.scope.kinds },
    availability: o.availability ? structuredClone(p.availability) : structuredClone(DEFAULT_AVAILABILITY),
    prefs: o.prefs ? structuredClone(p.prefs) : structuredClone(DEFAULT_SCHEDULE_PREFS),
  })
}

/* --------------------------------------------------------------- re-planning */

export interface ReplanPreview {
  sim: SimResult
  from: string
  end: string
  /** Pending tasks whose work goes back into the pool. */
  drop: PlanTask[]
  /** Tasks that stay where they are (pinned, added by hand, revision, finished). */
  keep: PlanTask[]
  /** Manual or revision tasks that were overdue and move to the first study day. */
  bring: PlanTask[]
  /** First day with study time from `from` (where overdue kept tasks go). */
  bringTo: string
}

/**
 * What re-planning from a date would do, without saving: unfinished work (with current estimates, so changed
 * estimates count from now on) is placed again from `from`, around tasks that stay put.
 */
export function previewReplan(planId: ID, opts: { from?: string; end?: string; restart?: boolean; override?: Partial<Pick<StudyPlan, 'scope' | 'availability' | 'prefs'>> } = {}): ReplanPreview | undefined {
  const data = getState()
  const found = data.plans.find((x) => x.id === planId)
  if (!found) return undefined
  const p: StudyPlan = { ...found, ...(opts.override ?? {}) }
  const today = todayKey()
  const from = opts.from && opts.from > today ? opts.from : today
  const end = opts.end ?? p.currentEnd
  const cur = currentTasks(p, data.planTasks)
  const open = (t: PlanTask) => t.status === 'pending' || t.status === 'partial'
  // A planned break always wins: unfinished scheduled work on a break day goes back to be re-planned, even if moved by hand.
  const onBreak = (t: PlanTask) => !t.manual && p.breaks.some((x) => t.date >= x.start && t.date <= x.end)
  const stays = (t: PlanTask) => (t.manual || t.pinned || t.kind === 'revision') && !onBreak(t)
  const drop = cur.filter((t) => open(t) && !stays(t) && t.itemKey && !t.itemKey.startsWith('rev:'))
  const bring = cur.filter((t) => open(t) && stays(t) && t.date < from && !isPausedOn(p, t.date))
  const keep = cur.filter((t) => !drop.includes(t))
  const bringTo = nextStudyDay(p, from)
  const reserved: Record<string, number> = {}
  for (const t of keep) if (open(t)) {
    const d = bring.includes(t) ? bringTo : t.date
    if (d >= from) reserved[d] = (reserved[d] ?? 0) + Math.max(0, t.estimateMin - t.doneMin)
  }
  const v = p.versions.find((x) => x.id === p.versionId)
  const restart = opts.restart ?? v?.reason === 'restart'
  const covered = coveredBase(v, cur, (t) => !drop.includes(t) && open(t))
  const items = toSched(data, itemsInScope(data, p.scope), (i, est) => plannedLeft(i, est, covered.get(i.key) ?? 0, restart))
  // A pause being ended by this re-plan stops the day before `from` (or vanishes if it would cover no days).
  const pauses = p.pauses.flatMap((x) => {
    if (x.resumedOn) return [x]
    const last = addDays(from, -1)
    if (last < x.start) return []
    return [{ ...x, end: x.end && x.end < last ? x.end : last }]
  })
  const sim = simulate({ items, from, end, availability: p.availability, prefs: p.prefs, breaks: p.breaks, pauses, reserved, today })
  return { sim, from, end, drop, keep, bring, bringTo }
}

/** Applies a re-plan preview. Partly done tasks keep their done part as history; the rest is scheduled again. */
export function applyReplan(planId: ID, pv: ReplanPreview, opts: { end?: string } = {}): void {
  const p = getPlan(planId)
  if (!p) return
  const dropIds = new Set(pv.drop.map((t) => t.id))
  const bringIds = new Set(pv.bring.map((t) => t.id))
  const at = nowIso()
  setSlice('planTasks', (l) => [
    ...l.flatMap((t) => {
      if (bringIds.has(t.id)) return [{ ...t, date: pv.bringTo, moves: [...(t.moves ?? []), { from: t.date, to: pv.bringTo, at, why: 'Overdue, moved when re-planning' }] }]
      if (!dropIds.has(t.id)) return [t]
      if (t.doneMin > 0) return [{ ...t, estimateMin: t.doneMin, status: 'done' as const, notes: [t.notes, 'Part done; the rest was re-planned.'].filter(Boolean).join(' ') }]
      return []
    }),
    ...tasksFrom(pv.sim, planId, p.versionId),
  ])
  patchPlan(planId, (x) => ({ ...x, currentEnd: opts.end ?? x.currentEnd, status: x.status === 'completed' ? 'active' : x.status }))
}

/** Re-plans the unfinished work from a date (today by default), optionally to a new deadline. */
export function replan(planId: ID, opts: { from?: string; end?: string } = {}): ReplanPreview | undefined {
  const pv = previewReplan(planId, opts)
  if (pv) applyReplan(planId, pv, { end: opts.end })
  return pv
}

/** A new deadline (the original is kept); the remaining work is re-planned to it. */
export function changeDeadline(planId: ID, end: string): void {
  replan(planId, { end })
}

/* ------------------------------------------------------------------- tasks */

function patchTask(id: ID, fn: (t: PlanTask) => PlanTask): PlanTask | undefined {
  let out: PlanTask | undefined
  setSlice('planTasks', (l) => l.map((t) => (t.id === id ? (out = fn(t)) : t)))
  return out
}

function afterProgress(t: PlanTask): void {
  if (!t.planId) return
  const s = getState()
  const p = s.plans.find((x) => x.id === t.planId)
  if (!p) return
  const cur = currentTasks(p, s.planTasks)
  // Done when every task is done or skipped, with at least one done.
  const allDone = cur.some((x) => x.status === 'done') && cur.every((x) => x.status === 'done' || x.status === 'skipped')
  const firstDay = t.completedAt ? t.completedAt.slice(0, 10) : undefined
  patchPlan(p.id, (x) => ({
    ...x,
    actualStart: x.actualStart ?? (t.doneMin > 0 ? firstDay : undefined),
    status: allDone && x.status === 'active' ? 'completed' : !allDone && x.status === 'completed' ? 'active' : x.status,
    completedAt: allDone ? (x.completedAt ?? nowIso()) : undefined,
  }))
}

/**
 * Records how much of a task's estimated workload is complete (minutes, 0 to its estimate). The change is added to
 * the workload item's progress, so the same work is never counted twice, and topic/resource status follows.
 */
export function recordTaskProgress(taskId: ID, doneMin: number, partial?: PlanTask['partial']): void {
  const t0 = getState().planTasks.find((t) => t.id === taskId)
  if (!t0) return
  const done = Math.max(0, Math.min(t0.estimateMin, Math.round(doneMin)))
  // A task without an estimate (older records) is simply done or not.
  const status = t0.estimateMin === 0 ? (doneMin > 0 ? 'done' : 'pending') : done >= t0.estimateMin ? 'done' : done > 0 ? 'partial' : 'pending'
  const t = patchTask(taskId, (t) => ({ ...t, doneMin: done, status, partial: partial ?? (status === 'partial' ? t.partial : undefined), completedAt: status !== 'pending' ? nowIso() : undefined }))
  if (!t) return
  syncItemProgress(t0, t)
  if (status === 'done' && t0.status !== 'done') {
    logActivity('task-completed', { subjectId: t.subjectId, ref: t.id })
    if (t.kind === 'revision' && t.topicId) markRevised(t.topicId)
  }
  afterProgress(t)
}

/** A task's completed work in its item's own units (estimate minutes, before the planning pace). */
function baseDone(t: PlanTask): number {
  return Math.min(t.doneMin, t.estimateMin) / (t.scale ?? 1)
}

/** Carries a task's change of completed work over to its item, counted once, in the item's own units. */
function syncItemProgress(before: PlanTask, after: PlanTask): void {
  if (!after.itemKey || after.itemKey.startsWith('rev:')) return
  const delta = baseDone(after) - baseDone(before)
  if (Math.abs(delta) > 0.001) addItemProgress(after.itemKey, delta)
  // Finishing the last planned session of an item completes it, even when 5-minute rounding left a few minutes over.
  if (after.status === 'done' && before.status !== 'done') {
    const s = getState()
    const rest = s.planTasks.some((x) => x.id !== after.id && x.planId === after.planId && x.versionId === after.versionId && x.itemKey === after.itemKey && x.status !== 'done')
    const est = itemEstimate(after.itemKey)
    const prev = s.itemProgress[after.itemKey]?.doneMin ?? 0
    if (!rest && est > 0 && prev < est && est - prev <= 5) addItemProgress(after.itemKey, est - prev)
  }
}

export function completeTask(taskId: ID): void {
  const t = getState().planTasks.find((x) => x.id === taskId)
  if (t) recordTaskProgress(taskId, t.estimateMin || 1)
}

export function uncompleteTask(taskId: ID): void {
  recordTaskProgress(taskId, 0)
}

/** Changes a task's estimated duration (kept where it is from now on). */
export function editTaskEstimate(taskId: ID, min: number): void {
  const t0 = getState().planTasks.find((t) => t.id === taskId)
  if (!t0) return
  const est = Math.max(5, Math.round(min))
  // The session still covers the same share of its item: only its planned time changes.
  const scale = t0.estimateMin > 0 ? (t0.scale ?? 1) * (est / t0.estimateMin) : t0.scale
  const t = patchTask(taskId, (t) => ({ ...t, estimateMin: est, scale, pinned: true, doneMin: Math.min(t.doneMin, est), status: t.doneMin >= est ? 'done' : t.status }))
  if (!t) return
  syncItemProgress(t0, t)
  afterProgress(t)
}

export function moveTask(taskId: ID, to: string, why?: string): void {
  patchTask(taskId, (t) => (t.date === to ? t : { ...t, date: to, pinned: true, moves: [...(t.moves ?? []), { from: t.date, to, at: nowIso(), why } satisfies TaskMove] }))
}

export function setTaskNotes(taskId: ID, notes: string): void {
  patchTask(taskId, (t) => ({ ...t, notes: notes.trim() || undefined }))
}

/** Skips an unfinished scheduled session: it no longer counts as planned work (re-planning can place it again). */
export function skipTask(taskId: ID): void {
  const t = patchTask(taskId, (t) => (t.status === 'done' ? t : { ...t, status: 'skipped' }))
  if (t) afterProgress(t)
}

export function unskipTask(taskId: ID): void {
  const t = patchTask(taskId, (t) => (t.status === 'skipped' ? { ...t, status: t.doneMin > 0 ? 'partial' : 'pending' } : t))
  if (t) afterProgress(t)
}

export interface NewTask {
  planId?: ID
  date: string
  title: string
  kind: PlanTask['kind']
  subjectId?: string
  topicId?: ID
  estimateMin: number
  notes?: string
}

/** An activity added by hand, to a plan's day or outside any plan. */
export function addTask(n: NewTask): ID {
  const p = n.planId ? getPlan(n.planId) : undefined
  const id = uid('k-')
  const t: PlanTask = {
    id, planId: p?.id, versionId: p?.versionId, title: n.title.trim(), kind: n.kind, subjectId: n.subjectId, topicId: n.topicId, date: n.date,
    originalDate: n.date, estimateMin: Math.max(5, Math.round(n.estimateMin)), doneMin: 0, status: 'pending', manual: true, pinned: true,
    notes: n.notes?.trim() || undefined, createdAt: nowIso(),
  }
  setSlice('planTasks', (l) => [...l, t])
  if (p?.status === 'completed') patchPlan(p.id, (x) => ({ ...x, status: 'active', completedAt: undefined }))
  return id
}

/** Edits a task added by hand: its name, kind, subject and topic, duration, date and plan. */
export function editTask(taskId: ID, n: NewTask): void {
  const t = getState().planTasks.find((x) => x.id === taskId)
  if (!t?.manual) return
  const p = n.planId ? getPlan(n.planId) : undefined
  const moved = n.date !== t.date
  patchTask(taskId, (x) => ({
    ...x, planId: p?.id, versionId: p?.versionId, title: n.title.trim(), kind: n.kind, subjectId: n.subjectId, topicId: n.topicId,
    estimateMin: Math.max(5, Math.round(n.estimateMin)), date: n.date, pinned: true,
    moves: moved ? [...(x.moves ?? []), { from: x.date, to: n.date, at: nowIso(), why: 'Edited' }] : x.moves,
  }))
}

/** Deletes a task added by hand. Finished work is kept unless `force`. */
export function deleteTask(taskId: ID): void {
  const t = getState().planTasks.find((x) => x.id === taskId)
  if (!t) return
  if (t.itemKey && !t.itemKey.startsWith('rev:') && t.doneMin > 0) addItemProgress(t.itemKey, -baseDone(t))
  setSlice('planTasks', (l) => l.filter((x) => x.id !== taskId))
  afterProgress(t)
}

/* ------------------------------------------------------------ pause and resume */

/** Pauses a plan from today: for some days, until a date, or until resumed by hand. */
export function pausePlan(planId: ID, o: { days?: number; until?: string; reason?: string }): void {
  const today = todayKey()
  const end = o.until ?? (o.days ? addDays(today, Math.max(1, o.days) - 1) : undefined)
  patchPlan(planId, (p) => ({ ...p, status: 'paused', pauses: [...p.pauses, { id: uid('pause-'), start: today, end, reason: o.reason?.trim() || undefined }] }))
}

export interface ResumeOptions {
  /** First day back (option C), default today. */
  date?: string
  /** New duration from the first day back (option D). */
  days?: number
}

/** How long the open pause lasts if resumed on `on` (the paused calendar days). */
export function pausedDays(p: StudyPlan, on = todayKey()): number {
  const pause = openPause(p) ?? p.pauses[p.pauses.length - 1]
  if (!pause) return 0
  return Math.max(0, diffDays(on, pause.start))
}

/** The deadline each resume option leads to. */
export function resumeDeadline(p: StudyPlan, mode: ResumeMode, o: ResumeOptions = {}): string {
  const on = o.date ?? todayKey()
  if (mode === 'keep') return p.currentEnd
  if (mode === 'duration') return endFor(on, o.days ?? 7)
  return addDays(p.currentEnd, pausedDays(p, on))
}

/** Preview of a resume option (nothing saved). Shift moves the remaining tasks; the others re-plan the unfinished work. */
export function previewResume(planId: ID, mode: ResumeMode, o: ResumeOptions = {}): ReplanPreview | undefined {
  const p = getPlan(planId)
  if (!p) return undefined
  const on = o.date && o.date > todayKey() ? o.date : todayKey()
  return previewReplan(planId, { from: on, end: resumeDeadline(p, mode, { ...o, date: on }) })
}

/**
 * Resumes a paused plan:
 *  A shift: remaining tasks move forward by the length of the pause, and so does the expected end;
 *  B keep: the remaining work is spread before the current deadline (the preview warns when that needs more time a day);
 *  C from-date: as A, from a day you choose;
 *  D duration: the remaining work gets a new number of days from the first day back.
 * Completed work is never scheduled again.
 */
export function resumePlan(planId: ID, mode: ResumeMode, o: ResumeOptions = {}): void {
  const p = getPlan(planId)
  if (!p) return
  const today = todayKey()
  const on = o.date && o.date > today ? o.date : today
  const pause = openPause(p) ?? [...p.pauses].reverse().find((x) => !x.resumedOn)
  const gap = pausedDays(p, on)
  const end = resumeDeadline(p, mode, { ...o, date: on })
  patchPlan(planId, (x) => ({
    ...x,
    status: 'active',
    // A pause resumed on the day it began covered no days: it is dropped rather than kept as an empty record.
    pauses: x.pauses.flatMap((q) => (q.id !== pause?.id ? [q] : on <= q.start ? [] : [{ ...q, end: addDays(on, -1), resumedOn: on, resume: mode }])),
  }))
  if (mode === 'shift' || mode === 'from-date') {
    // Literal shift: every unfinished task from the pause start moves forward by the paused days,
    // then off any day without study time (rest day, break) to the next one that has some.
    const fresh = getPlan(planId)!
    const at = nowIso()
    const startShift = pause?.start ?? on
    setSlice('planTasks', (l) =>
      l.map((t) => {
        if (t.planId !== planId || t.versionId !== fresh.versionId || !(t.status === 'pending' || t.status === 'partial') || t.date < startShift) return t
        let d = addDays(t.date, gap)
        for (let n = 0; n < 60 && baseDay(d, fresh.availability, fresh.breaks, fresh.pauses).min <= 0; n++) d = addDays(d, 1)
        return { ...t, date: d, moves: [...(t.moves ?? []), { from: t.date, to: d, at, why: 'Plan resumed after a pause' }] }
      }),
    )
    patchPlan(planId, (x) => ({ ...x, currentEnd: end }))
  } else {
    replan(planId, { from: on, end })
  }
}

/* ----------------------------------------------------------------- breaks */

/** Adds a planned break: no study on those days. It extends the deadline, uses buffer days, or is made up on other days. */
export function addBreak(planId: ID, b: { start: string; end: string; label?: string; mode: BreakMode }): void {
  const p = getPlan(planId)
  if (!p || b.end < b.start) return
  let addedDays: number | undefined
  let end = p.currentEnd
  if (b.mode === 'extend') {
    // Move the deadline out by as many study days as the break takes away.
    let lost = 0
    for (let d = b.start; d <= b.end; d = addDays(d, 1)) if (baseDay(d, p.availability, [], []).min > 0) lost++
    let added = 0
    let n = 0
    while (added < lost && n < 366) {
      end = addDays(end, 1)
      n++
      if (baseDay(end, p.availability, p.breaks, p.pauses).min > 0) added++
    }
    addedDays = n
  }
  patchPlan(planId, (x) => ({ ...x, breaks: [...x.breaks, { id: uid('brk-'), start: b.start, end: b.end, label: b.label?.trim() || undefined, mode: b.mode, createdAt: nowIso(), addedDays }] }))
  // Tasks inside the break (even ones placed by hand) go back to be re-planned.
  setSlice('planTasks', (l) => l.map((t) => (t.planId === planId && t.versionId === p.versionId && t.date >= b.start && t.date <= b.end && (t.status === 'pending' || t.status === 'partial') && !t.manual ? { ...t, pinned: false } : t)))
  replan(planId, { from: b.start, end })
}

export function removeBreak(planId: ID, breakId: ID): void {
  const p = getPlan(planId)
  const br = p?.breaks.find((x) => x.id === breakId)
  if (!p || !br) return
  const end = br.addedDays ? addDays(p.currentEnd, -br.addedDays) : p.currentEnd
  patchPlan(planId, (x) => ({ ...x, breaks: x.breaks.filter((y) => y.id !== breakId) }))
  replan(planId, { from: br.start, end: end < p.currentStart ? p.currentEnd : end })
}

/* -------------------------------------------------------------- missed work */

export type MissedOption = 'next-day' | 'spread-week' | 'custom-date' | 'recalculate' | 'keep-deadline'

/** Next date from `from` with study time in this plan. */
export function nextStudyDay(p: StudyPlan, from: string): string {
  let d = from
  for (let n = 0; n < 120; n++, d = addDays(d, 1)) if (baseDay(d, p.availability, p.breaks, p.pauses).min > 0) return d
  return from
}

/** Where overdue tasks would go with a simple move, and which days would then be over their availability. */
export function previewMoveOverdue(planId: ID, option: 'next-day' | 'spread-week' | 'custom-date', date?: string): { moves: { task: PlanTask; to: string }[]; load: Record<string, { planned: number; capacity: number }>; overloaded: string[] } {
  const s = getState()
  const p = s.plans.find((x) => x.id === planId)!
  const today = todayKey()
  const overdue = currentTasks(p, s.planTasks).filter((t) => t.date < today && (t.status === 'pending' || t.status === 'partial') && !isPausedOn(p, t.date))
  const cur = currentTasks(p, s.planTasks).filter((t) => t.date >= today && (t.status === 'pending' || t.status === 'partial'))
  const load: Record<string, { planned: number; capacity: number }> = {}
  const add = (d: string, m: number) => {
    load[d] ??= { planned: 0, capacity: baseDay(d, p.availability, p.breaks, p.pauses).min }
    load[d].planned += m
  }
  for (const t of cur) add(t.date, t.estimateMin - t.doneMin)
  const moves: { task: PlanTask; to: string }[] = []
  if (option === 'spread-week') {
    const days: string[] = []
    for (let d = nextStudyDay(p, today), n = 0; days.length < 7 && n < 60; d = nextStudyDay(p, addDays(d, 1)), n++) days.push(d)
    for (const d of days) load[d] ??= { planned: 0, capacity: baseDay(d, p.availability, p.breaks, p.pauses).min }
    for (const t of [...overdue].sort((a, b) => b.estimateMin - a.estimateMin)) {
      const best = days.reduce((a, b) => (load[b].capacity - load[b].planned > load[a].capacity - load[a].planned ? b : a), days[0])
      moves.push({ task: t, to: best })
      add(best, t.estimateMin - t.doneMin)
    }
  } else {
    const to = option === 'custom-date' && date ? date : nextStudyDay(p, today)
    for (const t of overdue) {
      moves.push({ task: t, to })
      add(to, t.estimateMin - t.doneMin)
    }
  }
  const overloaded = Object.entries(load).filter(([, v]) => v.planned > v.capacity).map(([d]) => d).sort()
  return { moves, load, overloaded }
}

/** Keeps a record of missed work and how it was handled (the moves themselves are kept on each task). */
export function logMissed(planId: ID, tasks: PlanTask[], resolution: MissedDayRecord['resolution']): void {
  if (!tasks.length) return
  const rec: MissedDayRecord = {
    id: uid('mis-'), planId, dates: [...new Set(tasks.map((t) => t.date))].sort(), tasks: tasks.length,
    minutes: tasks.reduce((n, t) => n + Math.max(0, t.estimateMin - t.doneMin), 0), resolution, at: nowIso(),
  }
  setSlice('missed', (l) => [...l, rec])
}

export function applyMoveOverdue(planId: ID, moves: { task: PlanTask; to: string }[], why: string): void {
  const at = nowIso()
  const map = new Map(moves.map((m) => [m.task.id, m.to]))
  setSlice('planTasks', (l) => l.map((t) => (map.has(t.id) && t.planId === planId ? { ...t, date: map.get(t.id)!, pinned: true, moves: [...(t.moves ?? []), { from: t.date, to: map.get(t.id)!, at, why }] } : t)))
}

/* -------------------------------------------------------- restart and continue */

/** Starts the plan again from the beginning as a new version. The previous version and all study records are kept. */
export function restartPlan(planId: ID, o: { start: string; durationDays: number }): void {
  const s = getState()
  const p = s.plans.find((x) => x.id === planId)
  if (!p) return
  const end = endFor(o.start, o.durationDays)
  const items = toSched(s, itemsInScope(s, p.scope), (_i, est) => est)
  const sim = simulate({ items, from: o.start, end, availability: p.availability, prefs: p.prefs, breaks: p.breaks.filter((b) => b.end >= o.start), today: todayKey() })
  const v = newVersion(p, 'restart', o.start, end, sim, {}, 'Started again from the beginning')
  patchPlan(planId, (x) => ({
    ...x, status: 'active', versions: [...x.versions, v], versionId: v.id, currentStart: o.start, currentEnd: end, durationDays: o.durationDays,
    completedAt: undefined, actualStart: undefined, pauses: x.pauses.map((q) => (q.resumedOn ? q : { ...q, resumedOn: todayKey(), end: q.end ?? addDays(todayKey(), -1) })),
  }))
  setSlice('planTasks', (l) => [...l, ...tasksFrom(sim, planId, v.id)])
}

/** Continues with only the unfinished workload, as a new version from a new date to a new deadline. Completed work is carried over. */
export function continuePlan(planId: ID, o: { start: string; end: string }): void {
  const s = getState()
  const p = s.plans.find((x) => x.id === planId)
  if (!p) return
  const prev = p.versions.find((x) => x.id === p.versionId)
  const baseline: Record<string, number> = { ...(prev?.baseline ?? {}) }
  for (const t of currentTasks(p, s.planTasks)) {
    const k = t.itemKey ?? 'other'
    const m = Math.min(t.doneMin, t.estimateMin)
    if (m > 0) baseline[k] = (baseline[k] ?? 0) + m
  }
  const restart = prev?.reason === 'restart'
  const covered = coveredBase(prev, currentTasks(p, s.planTasks))
  const items = toSched(s, itemsInScope(s, p.scope), (i, est) => plannedLeft(i, est, covered.get(i.key) ?? 0, restart))
  const sim = simulate({ items, from: o.start, end: o.end, availability: p.availability, prefs: p.prefs, breaks: p.breaks.filter((b) => b.end >= o.start), today: todayKey() })
  const v = { ...newVersion(p, 'continue', o.start, o.end, sim, baseline, 'Continued with the remaining workload'), baselineBase: Object.fromEntries(covered) }
  patchPlan(planId, (x) => ({
    ...x, status: 'active', versions: [...x.versions, v], versionId: v.id, currentStart: o.start, currentEnd: o.end, durationDays: diffDays(o.end, o.start) + 1,
    completedAt: undefined, pauses: x.pauses.map((q) => (q.resumedOn ? q : { ...q, resumedOn: todayKey(), end: q.end ?? addDays(todayKey(), -1) })),
  }))
  setSlice('planTasks', (l) => [...l, ...tasksFrom(sim, planId, v.id)])
}

/** Preview for restart or continue (nothing saved). */
export function previewNewVersion(planId: ID, kind: 'restart' | 'continue', start: string, end: string): SimResult | undefined {
  const s = getState()
  const p = s.plans.find((x) => x.id === planId)
  if (!p) return undefined
  let items: SchedItem[]
  if (kind === 'restart') items = toSched(s, itemsInScope(s, p.scope), (_i, est) => est)
  else {
    const prev = p.versions.find((x) => x.id === p.versionId)
    const covered = coveredBase(prev, currentTasks(p, s.planTasks))
    const restart = prev?.reason === 'restart'
    items = toSched(s, itemsInScope(s, p.scope), (i, est) => plannedLeft(i, est, covered.get(i.key) ?? 0, restart))
  }
  return simulate({ items, from: start, end, availability: p.availability, prefs: p.prefs, breaks: p.breaks.filter((b) => b.end >= start), today: todayKey() })
}

/** Weekday name helper for UI copy. */
export function weekdayName(i: number): string {
  return fromDateKey(addDays('2026-11-29', i)).toLocaleDateString(undefined, { weekday: 'short' })
}
