import type { PlanStatus } from '../../types/models'
import type { Performance } from '../../lib/planStats'

/** How a plan's status reads in lists and headers. */
export const STATUS_BADGE: Record<PlanStatus, { tone: 'green' | 'amber' | 'neutral' | 'blue'; label: string }> = {
  active: { tone: 'blue', label: 'Active' }, paused: { tone: 'amber', label: 'Paused' }, draft: { tone: 'neutral', label: 'Draft' }, completed: { tone: 'green', label: 'Completed' }, archived: { tone: 'neutral', label: 'Archived' },
}

/** Text colour for schedule performance; always shown with its label. */
export const PERF_TONE: Record<Performance, string> = { ahead: 'text-ok', on: 'text-zinc-200', slightly: 'text-warn', significantly: 'text-bad', paused: 'text-zinc-400', done: 'text-ok', 'not-started': 'text-zinc-400' }
