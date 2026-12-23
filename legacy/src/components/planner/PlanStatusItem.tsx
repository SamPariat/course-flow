import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { useAppData } from '../../store/store'
import { livePlans, performance, PERFORMANCE_LABEL, planDay } from '../../lib/planStats'

const TONE: Record<string, string> = { ahead: 'text-ok', on: 'text-zinc-300', slightly: 'text-warn', significantly: 'text-bad', paused: 'text-zinc-400', done: 'text-ok', 'not-started': 'text-zinc-400' }

/** Status bar: the most recent active plan, its day and how it is going. */
export function PlanStatusItem() {
  const data = useAppData()
  const plan = livePlans(data)[0]
  if (!plan) return null
  const perf = performance(plan, data.planTasks)
  const d = planDay(plan)
  return (
    <Link to={`/planner/${plan.id}`} className="flex h-full min-w-0 items-center gap-1.5 px-2 hover:bg-white/[0.06] hover:text-zinc-100" title="Open the plan">
      <CalendarDays size={12} className="shrink-0" />
      <span className="truncate">{plan.name}</span>
      <span className="hidden shrink-0 text-zinc-500 sm:inline">{d.day > 0 && d.day <= d.of ? `day ${d.day} of ${d.of}` : d.day <= 0 ? 'starts soon' : 'past deadline'}</span>
      <span className={`hidden shrink-0 md:inline ${TONE[perf.status]}`}>{PERFORMANCE_LABEL[perf.status]}</span>
    </Link>
  )
}
