import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Link2, TriangleAlert } from 'lucide-react'
import type { SimResult } from '../../lib/schedule'
import { fmtH } from '../../lib/duration'
import { addDays, diffDays, fmtDay, fmtWeekday, weekStart } from '../../lib/dates'
import { Button } from '../ui/Button'
import { LoadChart, type LoadRow } from './LoadChart'
import { useSubjects } from '../../data/subjects'
import { KIND_ONE } from '../../lib/workload'

export function simRows(sim: SimResult, by: 'day' | 'week'): LoadRow[] {
  const byDate = new Map<string, Record<string, number>>()
  for (const s of sim.sessions) {
    const k = by === 'day' ? s.date : weekStart(s.date)
    const m = byDate.get(k) ?? {}
    m[s.subjectId] = (m[s.subjectId] ?? 0) + s.minutes
    byDate.set(k, m)
  }
  if (by === 'day') return sim.days.map((d) => ({ key: d.date, label: fmtDay(d.date), bySubject: byDate.get(d.date) ?? {}, capacity: d.capacityMin + d.reservedMin }))
  const weeks = new Map<string, number>()
  for (const d of sim.days) weeks.set(weekStart(d.date), (weeks.get(weekStart(d.date)) ?? 0) + d.capacityMin + d.reservedMin)
  return [...weeks.entries()].map(([w, cap]) => ({ key: w, label: `Week of ${fmtDay(w)}`, bySubject: byDate.get(w) ?? {}, capacity: cap }))
}

function Fig({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'bad' | 'warn' }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-zinc-500">{label}</div>
      <div className={`num truncate text-[15px] font-semibold ${tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : 'text-zinc-50'}`}>{value}</div>
      {hint && <div className="truncate text-[12px] text-zinc-500">{hint}</div>}
    </div>
  )
}

/**
 * The simulation of a schedule before it is confirmed: workload, available time, required and actual daily load,
 * expected completion, feasibility, overloaded and extra-time days, buffer, and the distribution per day or week.
 * Every number comes from the actual workload and availability.
 */
export function FeasibilityPanel({ sim, end, onUseDays, onAddPerDay, showFirstDays = true }: { sim: SimResult; end: string; onUseDays?: (days: number) => void; onAddPerDay?: (min: number) => void; showFirstDays?: boolean }) {
  const f = sim.feasibility
  const subjects = useSubjects()
  const span = sim.days.length
  const late = f.expectedEnd && f.expectedEnd > end ? diffDays(f.expectedEnd, end) : 0
  const nothing = f.totalMin === 0
  const firstDays = [...new Set(sim.sessions.map((s) => s.date))].slice(0, 3)
  return (
    <div className="space-y-3">
      <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[13px] ${nothing ? 'border-zinc-700 text-zinc-300' : f.feasible ? 'border-sprout-500/60 bg-sprout-500/10 text-zinc-200' : 'border-bad/60 bg-bad/10 text-zinc-200'}`} role="status">
        {nothing ? <CircleAlert size={16} className="mt-0.5 shrink-0 text-zinc-400" /> : f.feasible ? <CircleCheck size={16} className="mt-0.5 shrink-0 text-ok" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0 text-bad" />}
        <div>
          {nothing ? (
            <p>There is no remaining workload in this selection. Choose subjects or topics with work left, or include more activity types.</p>
          ) : f.feasible ? (
            <p><span className="font-medium text-zinc-50">Fits.</span> {fmtH(f.totalMin)} of work in {fmtH(f.availableMin)} of available time, finishing {f.expectedEnd ? `${fmtWeekday(f.expectedEnd)} ${fmtDay(f.expectedEnd)}` : ''}{f.bufferDays ? `, with ${f.bufferDays} buffer day${f.bufferDays === 1 ? '' : 's'} kept free` : ''}.</p>
          ) : f.unplacedMin > 0 && f.availableMin === 0 && !f.expectedEnd ? (
            <p><span className="font-medium text-zinc-50">No study time.</span> Set study time on at least one weekday to schedule {fmtH(f.unplacedMin)} of work.</p>
          ) : (
            <>
              <p>
                <span className="font-medium text-zinc-50">Does not fit by {fmtDay(end)}.</span> The work needs {fmtH(f.totalMin)}, but only {fmtH(f.availableMin)} is available before the deadline: short by <span className="font-medium text-zinc-50">{fmtH(f.shortageMin)}</span>.
                {f.expectedEnd && <> At your current availability it would finish {fmtWeekday(f.expectedEnd)} {fmtDay(f.expectedEnd)}, {late} day{late === 1 ? '' : 's'} late.</>}
                {' '}No day is planned beyond its available time.
              </p>
              {f.suggestion && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {onUseDays && <Button size="sm" onClick={() => onUseDays(f.suggestion!.days)}>Make it {f.suggestion.days} days (to {fmtDay(f.suggestion.end)})</Button>}
                  {onAddPerDay && f.suggestion.extraPerDayMin > 0 && <Button size="sm" onClick={() => onAddPerDay(f.suggestion!.extraPerDayMin)}>Add {fmtH(f.suggestion.extraPerDayMin)} to each study day</Button>}
                  <span className="text-[12px] text-zinc-400">or change the deadline or the selection.</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {!nothing && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border border-zinc-800 bg-zinc-900 p-3 sm:grid-cols-4">
          <Fig label="Workload" value={fmtH(f.totalMin)} hint={f.revisionMin ? `${fmtH(f.workMin)} study + ${fmtH(f.revisionMin)} revision` : 'study'} />
          <Fig label="Available before the deadline" value={fmtH(f.availableMin)} hint={`${f.studyDays} study days`} tone={f.availableMin < f.totalMin ? 'bad' : undefined} />
          <Fig label="Needed a study day" value={fmtH(f.requiredAvgMin)} hint={`you have ${fmtH(f.capacityAvgMin)} on average`} tone={f.requiredAvgMin > f.capacityAvgMin ? 'bad' : undefined} />
          <Fig label="Expected completion" value={f.expectedEnd ? fmtDay(f.expectedEnd) : 'Not placed'} hint={`deadline ${fmtDay(end)}`} tone={late ? 'bad' : undefined} />
          <Fig label="Buffer" value={`${f.bufferDays} day${f.bufferDays === 1 ? '' : 's'}`} />
          <Fig label="Shortage" value={fmtH(f.shortageMin)} tone={f.shortageMin ? 'bad' : undefined} />
          <Fig label="Days with extra time" value={f.extraDays} hint={f.extraDays ? 'to make up for a break' : 'none'} tone={f.extraDays ? 'warn' : undefined} />
          <Fig label="Overloaded days" value={sim.days.filter((d) => d.plannedMin > d.capacityMin + d.reservedMin + 0.5 && d.state !== 'past').length} hint="planned over availability" />
        </div>
      )}

      {f.depsOverridden && (
        <p className="flex items-start gap-1.5 text-[12.5px] text-warn"><Link2 size={13} className="mt-0.5 shrink-0" /> Some prerequisites form a loop, so one topic was scheduled before a topic it depends on. Check the topics' "Study after" lists.</p>
      )}

      {!nothing && sim.sessions.length > 0 && (
        <LoadChart
          title={span <= 62 ? 'Daily workload' : 'Weekly workload'}
          subtitle={span <= 62 ? 'Planned study per day, by subject, against the time you have' : 'Planned study per week, by subject, against the time you have'}
          rows={simRows(sim, span <= 62 ? 'day' : 'week')}
        />
      )}
      {!nothing && span <= 62 && span > 7 && <LoadChart title="Weekly workload" rows={simRows(sim, 'week')} height={140} />}

      {showFirstDays && firstDays.length > 0 && (
        <section className="rounded-md border border-zinc-800">
          <h3 className="border-b border-zinc-800 px-3 py-1.5 text-[12.5px] font-semibold text-zinc-200">First days</h3>
          <div className="divide-y divide-zinc-800">
            {firstDays.map((d) => (
              <div key={d} className="px-3 py-1.5">
                <div className="text-[12px] text-zinc-500">{fmtWeekday(d)} {fmtDay(d)}</div>
                <ul>
                  {sim.sessions.filter((s) => s.date === d).map((s, i) => (
                    <li key={i} className="flex items-center gap-2 text-[12.5px]">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: subjects.find((x) => x.id === s.subjectId)?.color }} aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-zinc-200">{s.title}{s.detail ? <span className="text-zinc-500">: {s.detail}</span> : null}</span>
                      <span className="shrink-0 text-zinc-500">{KIND_ONE[s.kind]}{s.part[1] > 1 ? ` ${s.part[0]}/${s.part[1]}` : ''}</span>
                      <span className="num w-14 shrink-0 text-right text-zinc-300">{fmtH(s.minutes)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export { addDays }
