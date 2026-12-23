import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { MissedDayRecord, StudyPlan } from '../../types/models'
import { useAppData } from '../../store/store'
import { baselineMin, currentTasks, dayFigures, doneOn, planTotals } from '../../lib/planStats'
import { addDays, diffDays, fmtDay, todayKey, weekStart } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { Select, Stat } from '../ui/Primitives'

const REASON: Record<string, string> = { created: 'Created', restart: 'Started again', continue: 'Continued with the remaining work', resume: 'Resumed', replan: 'Re-planned' }

/**
 * Plan history: every version, and a comparison of a version's schedule as first generated with the schedule as it
 * stands now and with what was actually done: deadlines, workload by week, completed hours and missed days.
 */
export function HistoryTab({ plan }: { plan: StudyPlan }) {
  const data = useAppData()
  const today = todayKey()
  const [baseId, setBaseId] = useState(plan.versions[0]?.id ?? '')
  const base = plan.versions.find((v) => v.id === baseId) ?? plan.versions[0]
  const cur = plan.versions.find((v) => v.id === plan.versionId)
  const tasks = currentTasks(plan, data.planTasks)
  const totalsNow = planTotals(plan, data.planTasks)
  if (!base) return <p className="text-[13px] text-zinc-500">No versions yet.</p>

  const scheduledEnd = tasks.reduce((m, t) => (t.date > m ? t.date : m), plan.currentEnd)
  const from = [base.start, plan.currentStart].sort()[0]
  const to = [base.end, plan.currentEnd, scheduledEnd].sort()[2]
  const baseTotal = base.totalMin
  const baseOffset = Object.values(base.baseline).reduce((n, m) => n + m, 0)
  const curOffset = baselineMin(plan)
  const nowBy = new Map<string, number>()
  for (const t of tasks) if (t.status !== 'skipped') nowBy.set(t.date, (nowBy.get(t.date) ?? 0) + t.estimateMin)
  const doneBy = new Map<string, number>()
  for (const t of tasks) if (t.doneMin > 0) doneBy.set(doneOn(t), (doneBy.get(doneOn(t)) ?? 0) + Math.min(t.doneMin, t.estimateMin))
  const studyBy = new Map<string, number>()
  for (const s of data.sessions) if (s.planId === plan.id) studyBy.set(s.date, (studyBy.get(s.date) ?? 0) + s.minutes)
  // Missed: a past study day that had work scheduled at some point (even if it was moved away later) and nothing recorded.
  const scheduledOn = new Set<string>()
  for (const t of tasks) {
    scheduledOn.add(t.originalDate)
    for (const m of t.moves ?? []) scheduledOn.add(m.from)
  }
  const missed = new Set(dayFigures(plan, data.planTasks, data.sessions, from, to, today)
    .filter((d) => d.date < today && d.state !== 'break' && d.state !== 'paused' && scheduledOn.has(d.date) && d.doneMin === 0 && d.actualMin === 0 && !tasks.some((t) => t.doneMin > 0 && doneOn(t) === d.date))
    .map((d) => d.date))
  const moved = tasks.filter((t) => t.moves?.length).length

  // Weekly comparison.
  const weeks: { ws: string; base: number; now: number; done: number; study: number; missed: number }[] = []
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
    const row = { ws: w, base: 0, now: 0, done: 0, study: 0, missed: 0 }
    for (let i = 0; i < 7; i++) {
      const d = addDays(w, i)
      row.base += base.plannedByDate[d] ?? 0
      row.now += nowBy.get(d) ?? 0
      row.done += doneBy.get(d) ?? 0
      row.study += studyBy.get(d) ?? 0
      if (missed.has(d)) row.missed += 1
    }
    weeks.push(row)
  }

  // Cumulative: the chosen version as generated, the schedule now, and the work done (all from its start).
  const points: { label: string; date: string; base: number; now: number; done?: number }[] = []
  let cb = baseOffset
  let cn = curOffset
  let cd = curOffset
  for (let d = from; d <= to; d = addDays(d, 1)) {
    cb += base.plannedByDate[d] ?? 0
    cn += nowBy.get(d) ?? 0
    cd += doneBy.get(d) ?? 0
    points.push({ label: fmtDay(d), date: d, base: cb / 60, now: cn / 60, done: d <= today ? cd / 60 : undefined })
  }
  const deadlineShift = diffDays(plan.currentEnd, base.end)
  const handled = data.missed.filter((m) => m.planId === plan.id).sort((a, b) => (a.at < b.at ? 1 : -1))

  return (
    <div className="space-y-3">
      <section className="card overflow-x-auto">
        <h3 className="section-title border-b border-zinc-800 px-3 py-2">Versions</h3>
        <table className="table-compact w-full min-w-[620px]">
          <thead><tr><th>Version</th><th>How it began</th><th>Created</th><th>Dates</th><th className="text-right">Workload</th><th>Note</th></tr></thead>
          <tbody>
            {[...plan.versions].reverse().map((v) => (
              <tr key={v.id} className={v.id === plan.versionId ? 'bg-zinc-900' : ''}>
                <td className="whitespace-nowrap text-zinc-200">Version {v.n}{v.id === plan.versionId && <span className="ml-2 text-[12px] text-accent-300">current</span>}</td>
                <td className="text-zinc-300">{REASON[v.reason] ?? v.reason}</td>
                <td className="whitespace-nowrap text-zinc-400">{fmtDay(v.createdAt.slice(0, 10))}</td>
                <td className="whitespace-nowrap text-zinc-400">{fmtDay(v.start)} – {fmtDay(v.end)}</td>
                <td className="num text-right">{fmtH(v.totalMin)}</td>
                <td className="text-[12px] text-zinc-500">{v.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3 py-1.5">
          <h3 className="section-title">Planned, revised and actual</h3>
          <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-[12.5px] text-zinc-400">
            Compare with
            <Select aria-label="Version to compare with" className="w-auto max-w-full min-w-0" value={base.id} onChange={(e) => setBaseId(e.target.value)}>
              {plan.versions.map((v) => <option key={v.id} value={v.id}>Version {v.n} as first generated{v.n === 1 ? ' (original)' : ''}</option>)}
            </Select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-4 p-3 md:grid-cols-5">
          <Stat label="Deadline" value={fmtDay(plan.currentEnd)} hint={deadlineShift === 0 ? `Same as version ${base.n}` : `${Math.abs(deadlineShift)} days ${deadlineShift > 0 ? 'later' : 'earlier'} than ${fmtDay(base.end)}`} />
          <Stat label="Workload planned" value={fmtH(totalsNow.totalMin)} hint={`Version ${base.n}: ${fmtH(baseTotal)}`} />
          <Stat label="Completed" value={fmtH(totalsNow.doneMin)} hint={`${totalsNow.pct}% of the plan now`} />
          <Stat label="Missed days" value={missed.size} hint="Days with work scheduled and nothing recorded, even if the work was moved later" />
          <Stat label="Tasks moved" value={moved} hint={scheduledEnd > plan.currentEnd ? `Schedule runs to ${fmtDay(scheduledEnd)}` : 'Within the deadline'} />
        </div>
        <div className="px-1 pb-1">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={points} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="label" tick={{ fill: 'var(--chart-ink-2)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} interval="preserveStartEnd" minTickGap={28} />
              <YAxis tick={{ fill: 'var(--chart-ink-2)', fontSize: 12 }} tickLine={false} axisLine={false} width={40} tickFormatter={(v: number) => `${Math.round(v)} h`} allowDecimals={false} />
              {today >= from && today <= to && <ReferenceLine x={fmtDay(today)} stroke="var(--chart-axis)" strokeDasharray="3 3" label={{ value: 'Today', fill: 'var(--chart-ink-2)', fontSize: 12.5, position: 'insideTopLeft' }} />}
              <Tooltip cursor={{ stroke: 'var(--chart-axis)' }} content={({ active, label }) => {
                const p = active ? points.find((x) => x.label === label) : undefined
                if (!p) return null
                return (
                  <div className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-[12px] text-zinc-300">
                    <div className="mb-1 font-medium text-zinc-100">By {p.label}</div>
                    <div className="flex justify-between gap-4"><span>Version {base.n} plan</span><span className="num">{fmtH(Math.round(p.base * 60))}</span></div>
                    <div className="flex justify-between gap-4"><span>Schedule now</span><span className="num">{fmtH(Math.round(p.now * 60))}</span></div>
                    {p.done !== undefined && <div className="flex justify-between gap-4"><span>Done</span><span className="num">{fmtH(Math.round(p.done * 60))}</span></div>}
                  </div>
                )
              }} />
              <Line type="stepAfter" dataKey="base" name={`Version ${base.n} plan`} stroke="#a9a19a" strokeDasharray="5 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="now" name="Schedule now" stroke="var(--chart-series)" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="done" name="Done" stroke="#f4efe7" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 pb-2 text-[12px] text-zinc-400">
            <span className="flex items-center gap-1"><span className="w-3 border-t border-dashed border-[#a9a19a]" />Version {base.n} as first generated</span>
            <span className="flex items-center gap-1"><span className="w-3 border-t-2 border-[var(--chart-series)]" />Schedule now</span>
            <span className="flex items-center gap-1"><span className="w-3 border-t-2 border-[#f4efe7]" />Done</span>
            <span className="text-zinc-500">Cumulative workload, in hours</span>
          </div>
        </div>
        <div className="overflow-x-auto border-t border-zinc-800">
          <table className="table-compact w-full min-w-[560px]">
            <thead><tr><th>Week of</th><th className="text-right">Version {base.n} plan</th><th className="text-right">Schedule now</th><th className="text-right">Difference</th><th className="text-right">Done</th><th className="text-right">Study time</th><th className="text-right">Missed days</th></tr></thead>
            <tbody>
              {weeks.map((w) => {
                const diff = w.now - w.base
                return (
                  <tr key={w.ws} className={w.ws === weekStart(today) ? 'bg-zinc-900' : ''}>
                    <td className="whitespace-nowrap text-zinc-300">{fmtDay(w.ws)}</td>
                    <td className="num text-right">{w.base ? fmtH(w.base) : '–'}</td>
                    <td className="num text-right">{w.now ? fmtH(w.now) : '–'}</td>
                    <td className={`num text-right ${diff > 0 ? 'text-zinc-200' : diff < 0 ? 'text-zinc-400' : 'text-zinc-600'}`}>{diff === 0 ? '–' : `${diff > 0 ? '+' : '−'}${fmtH(Math.abs(diff))}`}</td>
                    <td className="num text-right">{w.done ? fmtH(w.done) : '–'}</td>
                    <td className="num text-right">{w.study ? fmtH(w.study) : '–'}</td>
                    <td className="num text-right">{w.missed || '–'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {cur && cur.id !== base.id && <p className="hint border-t border-zinc-800 px-3 py-2">The current version ({cur.n}) began on {fmtDay(cur.start)}{curOffset ? ` with ${fmtH(curOffset)} of work already done` : ''}.</p>}
      </section>

      {handled.length > 0 && (
        <section className="card overflow-x-auto">
          <h3 className="section-title border-b border-zinc-800 px-3 py-2">Missed work handled</h3>
          <table className="table-compact w-full min-w-[520px]">
            <thead><tr><th>When</th><th>Missed on</th><th className="text-right">Tasks</th><th className="text-right">Workload</th><th>What was done</th></tr></thead>
            <tbody>
              {handled.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap text-zinc-400">{fmtDay(m.at.slice(0, 10))}</td>
                  <td className="text-zinc-300">{m.dates.length > 3 ? `${fmtDay(m.dates[0])} – ${fmtDay(m.dates[m.dates.length - 1])} (${m.dates.length} days)` : m.dates.map(fmtDay).join(', ')}</td>
                  <td className="num text-right">{m.tasks}</td>
                  <td className="num text-right">{fmtH(m.minutes)}</td>
                  <td className="text-zinc-300">{RESOLUTION[m.resolution]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}

const RESOLUTION: Record<MissedDayRecord['resolution'], string> = {
  'next-day': 'Moved to the next study day',
  'spread-week': 'Spread over the coming week',
  'custom-date': 'Moved to a chosen date',
  recalculate: 'Remaining work re-planned',
  'keep-deadline': 'Re-planned, keeping the deadline',
  'weekly-review': 'Moved by a weekly review',
}
