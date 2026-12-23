import type { ID, PlanTask } from '../types/models'
import { getState, setSlice } from './store'
import { planningItems } from '../lib/workload'
import { nowIso } from '../lib/dates'

/**
 * Keeps the planner in step with the rest of the app. Completing a topic, a lecture, a resource or a book section's
 * questions anywhere ticks off its open sessions in running plans (marked done elsewhere, so no work is counted twice);
 * unticking them there reopens those sessions. The planner's own ticks already carry over the other way (actions.ts,
 * addItemProgress).
 */

/** Sessions that belong to the current schedule of a plan that is running, paused or finished. */
function liveTask(t: PlanTask, plans: ReturnType<typeof getState>['plans']): boolean {
  if (!t.itemKey || t.itemKey.startsWith('rev:') || t.manual) return false
  if (!t.planId) return false
  const p = plans.find((x) => x.id === t.planId)
  return !!p && (p.status === 'active' || p.status === 'paused' || p.status === 'completed') && t.versionId === p.versionId
}

/** Ticks off open sessions whose item is complete, and reopens sessions ticked off that way whose item no longer is. */
export function reconcileTasks(): void {
  const s = getState()
  if (!s.planTasks.length) return
  const items = new Map(planningItems(s).map((i) => [i.key, i]))
  let changed = false
  const at = nowIso()
  const next = s.planTasks.map((t) => {
    if (!liveTask(t, s.plans)) return t
    const i = items.get(t.itemKey!)
    if (!i || i.estimateMin <= 0) return t
    const full = i.doneMin >= i.estimateMin - 0.5
    if (full && (t.status === 'pending' || t.status === 'partial')) {
      changed = true
      return { ...t, status: 'done' as const, doneMin: t.estimateMin, completedAt: at, doneElsewhere: true }
    }
    if (!full && t.doneElsewhere && t.status === 'done') {
      changed = true
      return { ...t, status: 'pending' as const, doneMin: 0, completedAt: undefined, doneElsewhere: undefined }
    }
    return t
  })
  if (changed) setSlice('planTasks', () => next)
}

/**
 * Something was unticked outside the planner (a topic set back, a lecture or resource unwatched, questions cleared):
 * its finished sessions reopen, so the plan shows the work as still to do.
 */
export function reopenTasks(keys: string[]): void {
  if (!keys.length) return
  const s = getState()
  const want = new Set(keys)
  let changed = false
  const next = s.planTasks.map((t) => {
    if (!liveTask(t, s.plans) || !want.has(t.itemKey!) || (t.status !== 'done' && t.status !== 'partial')) return t
    changed = true
    return { ...t, status: 'pending' as const, doneMin: 0, completedAt: undefined, doneElsewhere: undefined, partial: undefined }
  })
  if (changed) setSlice('planTasks', () => next)
}

/** The planned book-section items (bq:…) the given questions belong to. */
export function sectionKeysOf(questionIds: ID[]): string[] {
  const want = new Set(questionIds)
  return planningItems(getState()).filter((i) => i.book?.questionIds.some((id) => want.has(id))).map((i) => i.key)
}
