import { CalendarArrowUp, Check, ChevronLeft, ChevronRight, Flag, Pause } from 'lucide-react'
import type { StudyPlan } from '../../types/models'
import { useAppData } from '../../store/store'
import { useSubjects } from '../../data/subjects'
import { baselineMin, currentTasks, dayFigures, isPausedOn, performance, PERFORMANCE_LABEL, planTotals } from '../../lib/planStats'
import { addDays, diffDays, fmtDay, fromDateKey, toDateKey, todayKey, weekStart } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { Button, IconButton } from '../ui/Button'
import { ProgressBar } from '../ui/Primitives'

const monthStart = (d: string) => `${d.slice(0, 7)}-01`
const monthEnd = (d: string) => {
  const x = fromDateKey(monthStart(d))
  x.setMonth(x.getMonth() + 1)
  x.setDate(0)
  return toDateKey(x)
}
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
const MONTH_SHORT = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' })

/** A month of the plan: what is planned each day and how it went, with the plan's dates marked. */
export function MonthView({ plan, anchor, setAnchor, onOpenDay }: { plan: StudyPlan; anchor: string; setAnchor: (d: string) => void; onOpenDay: (d: string) => void }) {
  const data = useAppData()
  const subjects = useSubjects()
  const today = todayKey()
  const ms = monthStart(anchor)
  const me = monthEnd(anchor)
  const gridStart = weekStart(ms)
  const gridEnd = addDays(weekStart(me), 6)
  const days = dayFigures(plan, data.planTasks, data.sessions, gridStart, gridEnd, today)
  const tasks = currentTasks(plan, data.planTasks)
  const max = Math.max(60, ...days.map((d) => Math.max(d.plannedMin, d.capacityMin)))
  const prev = toDateKey(new Date(fromDateKey(ms).getFullYear(), fromDateKey(ms).getMonth() - 1, 1))
  const next = toDateKey(new Date(fromDateKey(ms).getFullYear(), fromDateKey(ms).getMonth() + 1, 1))

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <IconButton size="sm" label="Previous month" onClick={() => setAnchor(prev)}><ChevronLeft size={15} /></IconButton>
        <IconButton size="sm" label="Next month" onClick={() => setAnchor(next)}><ChevronRight size={15} /></IconButton>
        <span className="min-w-40 text-[14px] font-semibold text-zinc-100">{MONTH.format(fromDateKey(ms))}</span>
        <Button size="sm" variant="ghost" onClick={() => setAnchor(today)}>Today</Button>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[640px] grid-cols-7 gap-px overflow-hidden rounded-md border border-zinc-800 bg-zinc-800">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="bg-zinc-900 px-2 py-1 text-[12px] text-zinc-500">{d}</div>)}
          {days.map((d) => {
            const inMonth = d.date >= ms && d.date <= me
            const inPlan = d.date >= plan.currentStart && d.date <= (plan.currentEnd > (tasks.at(-1)?.date ?? '') ? plan.currentEnd : tasks.reduce((m, t) => (t.date > m ? t.date : m), plan.currentEnd))
            const paused = isPausedOn(plan, d.date)
            const br = plan.breaks.find((b) => d.date >= b.start && d.date <= b.end)
            const allDone = d.tasks > 0 && d.doneTasks === d.tasks
            const bySubject = tasks.filter((t) => t.date === d.date).reduce<Record<string, number>>((m, t) => ((m[t.subjectId ?? 'other'] = (m[t.subjectId ?? 'other'] ?? 0) + t.estimateMin), m), {})
            const labels: string[] = []
            if (d.date === plan.currentStart) labels.push('plan starts')
            if (d.date === plan.currentEnd) labels.push('deadline')
            if (d.date === plan.originalEnd && plan.originalEnd !== plan.currentEnd) labels.push('original deadline')
            if (br) labels.push(`break${br.label ? `: ${br.label}` : ''}`)
            if (paused) labels.push('paused')
            if (d.missed) labels.push('missed')
            if (allDone) labels.push('completed')
            if (d.partial) labels.push('partly done')
            if (d.rescheduled) labels.push(`${d.rescheduled} rescheduled`)
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => onOpenDay(d.date)}
                aria-label={`${fmtDay(d.date)}: ${fmtH(d.plannedMin)} planned${labels.length ? `, ${labels.join(', ')}` : ''}`}
                className={`relative flex min-h-[84px] flex-col items-stretch p-1.5 text-left hover:bg-zinc-800/80 ${inMonth ? 'bg-zinc-900' : 'bg-zinc-950 text-zinc-600'} ${br || paused ? 'hatch' : ''} ${d.date === today ? 'outline outline-1 -outline-offset-1 outline-accent-500' : ''}`}
              >
                <span className="flex items-center gap-1">
                  <span className={`num text-[12px] ${d.date === today ? 'font-semibold text-accent-300' : inMonth ? 'text-zinc-300' : ''}`}>{Number(d.date.slice(8))}</span>
                  {d.date === plan.currentStart && <span className="rounded-sm bg-accent-600/25 px-1 text-[12px] text-accent-200">Start</span>}
                  {d.date === plan.currentEnd && <Flag size={11} className="text-warn" aria-hidden />}
                  {d.date === plan.originalEnd && plan.originalEnd !== plan.currentEnd && <Flag size={11} className="text-zinc-500" aria-hidden />}
                  {allDone && <Check size={12} className="text-ok" aria-hidden />}
                  {paused && <Pause size={11} className="text-zinc-400" aria-hidden />}
                  {d.rescheduled > 0 && <CalendarArrowUp size={11} className="text-zinc-400" aria-hidden />}
                </span>
                {d.plannedMin > 0 && (
                  <span className="mt-auto block">
                    <span className="flex h-1.5 overflow-hidden rounded-sm bg-zinc-800" style={{ width: `${Math.max(12, (d.plannedMin / max) * 100)}%` }}>
                      {Object.entries(bySubject).map(([s, m]) => <span key={s} style={{ width: `${(m / d.plannedMin) * 100}%`, background: subjects.find((x) => x.id === s)?.color ?? '#7a716b', opacity: allDone ? 0.45 : 1 }} />)}
                    </span>
                    <span className={`num text-[12px] ${d.plannedMin > d.capacityMin && inPlan && !br && !paused ? 'text-bad' : 'text-zinc-500'}`}>{fmtH(d.plannedMin)}{d.doneMin > 0 && !allDone ? `, ${fmtH(d.doneMin)} done` : ''}</span>
                  </span>
                )}
                {d.missed && <span className="mt-0.5 text-[12px] font-medium text-bad">Missed</span>}
                {d.partial && <span className="mt-0.5 text-[12px] text-warn">Partly done</span>}
                {br && !d.plannedMin && <span className="mt-auto truncate text-[12px] text-zinc-400">{br.label ?? 'Break'}</span>}
                {d.state === 'rest' && inPlan && !br && !paused && !d.plannedMin && <span className="mt-auto text-[12px] text-zinc-600">Rest</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-zinc-400">
        <span className="flex items-center gap-1"><span className="rounded-sm bg-accent-600/25 px-1 text-[12px] text-accent-200">Start</span> plan start</span>
        <span className="flex items-center gap-1"><Flag size={11} className="text-warn" /> deadline</span>
        <span className="flex items-center gap-1"><Flag size={11} className="text-zinc-500" /> original deadline</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm outline outline-1 outline-accent-500" /> today</span>
        <span className="flex items-center gap-1"><Check size={11} className="text-ok" /> completed</span>
        <span className="flex items-center gap-1"><span className="text-warn">Partly done</span></span>
        <span className="flex items-center gap-1"><span className="text-bad">Missed</span></span>
        <span className="flex items-center gap-1"><span className="hatch h-3 w-4 rounded-sm" /> break or pause</span>
        <span className="flex items-center gap-1"><CalendarArrowUp size={11} /> rescheduled tasks</span>
      </div>
    </div>
  )
}

/** The long view: deadlines, expected completion, monthly (and quarterly) milestones, subject targets. */
export function Roadmap({ plan }: { plan: StudyPlan }) {
  const data = useAppData()
  const subjects = useSubjects()
  const today = todayKey()
  const tasks = currentTasks(plan, data.planTasks)
  const totals = planTotals(plan, data.planTasks)
  const perf = performance(plan, data.planTasks, today)
  const base = baselineMin(plan)
  const lastTask = tasks.reduce((m, t) => (t.date > m ? t.date : m), plan.currentStart)
  const until = lastTask > plan.currentEnd ? lastTask : plan.currentEnd
  const doneBy = (d: string) => base + tasks.filter((t) => t.completedAt && t.completedAt.slice(0, 10) <= d).reduce((n, t) => n + Math.min(t.doneMin, t.estimateMin), 0)
  const plannedBy = (d: string) => base + tasks.filter((t) => t.originalDate <= d).reduce((n, t) => n + t.estimateMin, 0)
  const pct = (m: number) => (totals.totalMin ? Math.round((m / totals.totalMin) * 100) : 0)

  const months: { label: string; end: string; start: string }[] = []
  for (let m = monthStart(plan.currentStart); m <= until; m = toDateKey(new Date(fromDateKey(m).getFullYear(), fromDateKey(m).getMonth() + 1, 1))) {
    const e = monthEnd(m)
    months.push({ label: MONTH_SHORT.format(fromDateKey(m)), start: m < plan.currentStart ? plan.currentStart : m, end: e > until ? until : e })
  }
  const quarters: { label: string; end: string }[] = []
  if (diffDays(until, plan.currentStart) > 120) {
    for (let q = 0, s = plan.currentStart; s <= until; q++, s = addDays(s, 91)) {
      const e = addDays(s, 90) > until ? until : addDays(s, 90)
      quarters.push({ label: `Quarter ${q + 1}: ${fmtDay(s)} to ${fmtDay(e)}`, end: e })
    }
  }
  const status = (end: string) => {
    if (end >= today) return { text: end === until || end >= plan.currentEnd ? 'Upcoming' : 'In progress', tone: 'text-zinc-400' }
    const d = doneBy(end)
    const p = plannedBy(end)
    return d >= p - 15 ? { text: 'Reached', tone: 'text-ok' } : { text: `Behind by ${fmtH(p - d)}`, tone: 'text-bad' }
  }

  const bySubject = new Map<string, { total: number; done: number; last: string }>()
  for (const t of tasks) {
    const k = t.subjectId ?? 'other'
    const v = bySubject.get(k) ?? { total: 0, done: 0, last: t.date }
    v.total += t.estimateMin
    v.done += Math.min(t.doneMin, t.estimateMin)
    if (t.date > v.last) v.last = t.date
    bySubject.set(k, v)
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 rounded-md border border-zinc-800 bg-zinc-900 p-3 sm:grid-cols-5">
        <div><div className="text-[12px] text-zinc-500">Original deadline</div><div className="num text-[14px] font-semibold text-zinc-100">{fmtDay(plan.originalEnd)}</div></div>
        <div><div className="text-[12px] text-zinc-500">Current deadline</div><div className="num text-[14px] font-semibold text-zinc-100">{fmtDay(plan.currentEnd)}</div></div>
        <div><div className="text-[12px] text-zinc-500">Expected completion</div><div className={`num text-[14px] font-semibold ${perf.projectedEnd && perf.projectedEnd > plan.currentEnd ? 'text-bad' : 'text-zinc-100'}`}>{perf.projectedEnd ? fmtDay(perf.projectedEnd) : 'Not known yet'}</div><div className="text-[12px] text-zinc-500">at your pace so far{perf.scheduledEnd ? `; schedule ends ${fmtDay(perf.scheduledEnd)}` : ''}</div></div>
        <div><div className="text-[12px] text-zinc-500">Remaining workload</div><div className="num text-[14px] font-semibold text-zinc-100">{fmtH(totals.remainingMin)}</div></div>
        <div><div className="text-[12px] text-zinc-500">Overall</div><div className="flex items-center gap-2"><span className="num text-[14px] font-semibold text-zinc-100">{totals.pct}%</span><ProgressBar value={totals.pct} label="Plan completed" /></div><div className="text-[12px] text-zinc-500">{PERFORMANCE_LABEL[perf.status]}</div></div>
      </div>

      <section className="card overflow-x-auto">
        <h3 className="section-title border-b border-zinc-800 px-3 py-2">Monthly milestones</h3>
        <table className="table-compact w-full min-w-[520px]">
          <thead><tr><th>Month</th><th className="text-right">Planned by month end</th><th className="text-right">Done by month end</th><th>Status</th></tr></thead>
          <tbody>
            {months.map((m) => {
              const st = status(m.end)
              return (
                <tr key={m.label}>
                  <td className="text-zinc-200">{m.label}</td>
                  <td className="num text-right">{pct(plannedBy(m.end))}% <span className="text-zinc-500">({fmtH(plannedBy(m.end))})</span></td>
                  <td className="num text-right">{m.start <= today ? <>{pct(doneBy(m.end < today ? m.end : today))}% <span className="text-zinc-500">({fmtH(doneBy(m.end < today ? m.end : today))})</span></> : <span className="text-zinc-600">not yet</span>}</td>
                  <td className={st.tone}>{st.text}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      {quarters.length > 0 && (
        <section className="card overflow-x-auto">
          <h3 className="section-title border-b border-zinc-800 px-3 py-2">Quarterly milestones</h3>
          <table className="table-compact w-full min-w-[520px]">
            <thead><tr><th>Quarter</th><th className="text-right">Planned by its end</th><th>Status</th></tr></thead>
            <tbody>
              {quarters.map((q) => {
                const st = status(q.end)
                return <tr key={q.label}><td className="text-zinc-200">{q.label}</td><td className="num text-right">{pct(plannedBy(q.end))}%</td><td className={st.tone}>{st.text}</td></tr>
              })}
            </tbody>
          </table>
        </section>
      )}

      <section className="card overflow-x-auto">
        <h3 className="section-title border-b border-zinc-800 px-3 py-2">Subject completion targets</h3>
        <table className="table-compact w-full min-w-[520px]">
          <thead><tr><th>Subject</th><th className="text-right">Workload</th><th className="text-right">Done</th><th className="w-40">Progress</th><th className="text-right">Scheduled to finish</th></tr></thead>
          <tbody>
            {[...bySubject.entries()].map(([id, v]) => {
              const s = subjects.find((x) => x.id === id)
              const p = v.total ? Math.round((v.done / v.total) * 100) : 0
              return (
                <tr key={id}>
                  <td><span className="flex items-center gap-2 text-zinc-200"><span className="h-3 w-1 rounded-sm" style={{ background: s?.color ?? '#7a716b' }} />{s?.name ?? 'Other'}</span></td>
                  <td className="num text-right">{fmtH(v.total)}</td>
                  <td className="num text-right">{fmtH(v.done)}</td>
                  <td><div className="flex items-center gap-2"><ProgressBar value={p} color={s?.color} /><span className="num w-9 text-right text-[12px] text-zinc-500">{p}%</span></div></td>
                  <td className={`num text-right ${v.last > plan.currentEnd ? 'text-bad' : ''}`}>{fmtDay(v.last)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
