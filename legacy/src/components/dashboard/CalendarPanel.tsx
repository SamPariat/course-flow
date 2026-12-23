import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAppData } from '../../store/store'
import { addDays, fmtDay, fmtWeekday, toDateKey } from '../../lib/dates'
import { comingUp } from '../../lib/assessments'
import type { CfSummary } from '../../courseplanner/useCourseSummary'
import { Panel } from './Panel'

/** A month at a glance: days studied, planned and missed, and what is due. */
export function CalendarPanel({ today, cf, className = '' }: { today: string; cf: CfSummary | null | undefined; className?: string }) {
  const data = useAppData()
  const [offset, setOffset] = useState(0)
  const base = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + offset, 1)
  const first = toDateKey(base)
  const monthLabel = base.toLocaleDateString('en', { month: 'long', year: 'numeric' })
  const lead = (base.getDay() + 6) % 7 // Monday-first
  const dim = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  const sessionDays = new Set<string>(data.sessions.filter((x) => x.minutes > 0).map((x) => x.date))
  const due = new Map<string, string[]>()
  for (const a of comingUp(data.prefs.assessments, today)) due.set(a.date, [...(due.get(a.date) ?? []), a.title])
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => addDays(first, i))]
  while (cells.length % 7) cells.push(null)
  const btn = 'flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100'
  return (
    <Panel icon="calendar-blank" fold id="cal-h" title="Study calendar" className={className} action={
        <div className="flex items-center text-[12.5px] text-zinc-300">
          <button type="button" className={btn} aria-label="Previous month" onClick={() => setOffset((o) => o - 1)}><ChevronLeft size={16} /></button>
          <span className="min-w-[92px] text-center whitespace-nowrap">{monthLabel}</span>
          <button type="button" className={btn} aria-label="Next month" onClick={() => setOffset((o) => o + 1)}><ChevronRight size={16} /></button>
        </div>
      }>
      <table aria-labelledby="cal-h" className="w-full table-fixed text-center text-[13px]">
        <thead>
          <tr>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => <th key={d} scope="col" abbr={d} className="pb-1 text-[12px] font-normal text-zinc-500">{d.slice(0, 3)}</th>)}</tr>
        </thead>
        <tbody>
          {Array.from({ length: cells.length / 7 }, (_, w) => (
            <tr key={w}>
              {cells.slice(w * 7, w * 7 + 7).map((k, i) => {
                if (!k) return <td key={i} />
                const isToday = k === today
                const st = cf?.days[k]
                const did = st === 'done' || (!st && sessionDays.has(k)) || (st === 'missed' && sessionDays.has(k))
                const part = !did && st === 'partial'
                const miss = !did && st === 'missed'
                const soon = !did && !part && st === 'planned'
                const cls = did ? 'bg-accent-600 font-semibold text-zinc-100' : part ? 'bg-accent-800 text-accent-100' : miss ? 'text-warn underline decoration-2 underline-offset-4' : soon ? 'text-zinc-100' : 'text-zinc-500'
                const work = due.get(k)
                const label = `${did ? ', studied' : part ? ', partly done' : miss ? ', missed' : soon ? ', planned' : ''}${work ? `, due: ${work.join(', ')}` : ''}`
                return (
                  <td key={i} className="py-0.5">
                    <Link to="/course-planner" aria-label={`${fmtWeekday(k)}, ${fmtDay(k)}${label}${isToday ? ', today' : ''}`} aria-current={isToday ? 'date' : undefined}
                      className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded-md num hover:opacity-80 ${cls} ${isToday ? 'font-semibold shadow-[inset_0_-2px_0_#f4efe7]' : ''}`}>
                      {Number(k.slice(8))}
                      {work && <span aria-hidden className="absolute bottom-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-marigold-400" />}
                    </Link>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-zinc-400">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-accent-600" />Studied</span>
        <span className="flex items-center gap-1.5"><span className="text-zinc-100">24</span>Planned</span>
        <span className="flex items-center gap-1.5"><span className="text-warn underline decoration-2 underline-offset-4">20</span>Missed</span>
        {due.size > 0 && <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-marigold-400" />Due</span>}
      </div>
    </Panel>
  )
}
