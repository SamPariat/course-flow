import { useState, type DragEvent } from 'react'
import { ChevronLeft, ChevronRight, Clock, Plus, TriangleAlert } from 'lucide-react'
import type { PlanTask, StudyPlan } from '../../types/models'
import { useAppData } from '../../store/store'
import { moveTask } from '../../store/planActions'
import { currentTasks, dayFigures, isPausedOn, overdueTasks, weekFigures } from '../../lib/planStats'
import { addDays, fmtDay, fmtWeekday, todayKey, weekStart } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { useSubjects } from '../../data/subjects'
import { Button, IconButton } from '../ui/Button'
import { ProgressBar } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { TaskRow } from './TaskRow'
import { AddTaskDialog, LogTimeDialog } from './TaskDialogs'

function Nav({ label, onPrev, onNext, onToday, date, onDate }: { label: string; onPrev: () => void; onNext: () => void; onToday: () => void; date: string; onDate: (d: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <IconButton size="sm" label="Previous" onClick={onPrev}><ChevronLeft size={15} /></IconButton>
      <IconButton size="sm" label="Next" onClick={onNext}><ChevronRight size={15} /></IconButton>
      <span className="min-w-36 text-[14px] font-semibold text-zinc-100">{label}</span>
      <Button size="sm" variant="ghost" onClick={onToday}>Today</Button>
      <input type="date" className="field h-7 w-auto py-0 text-[12.5px]" value={date} onChange={(e) => e.target.value && onDate(e.target.value)} aria-label="Go to date" />
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'bad' }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-zinc-500">{label}</div>
      <div className={`num text-[14px] font-semibold ${tone === 'bad' ? 'text-bad' : 'text-zinc-100'}`}>{value}</div>
    </div>
  )
}

const STATE_NOTE: Record<string, string> = {
  rest: 'Rest day: no study time set for this weekday.',
  break: 'Planned break.',
  paused: 'Paused: work here does not become overdue.',
  buffer: 'Buffer day kept free for slippage.',
}

/** One day: its target, what is done, the actual time studied, the time available, and its tasks. */
export function DayView({ plan, date, setDate, onMissed }: { plan?: StudyPlan; date: string; setDate: (d: string) => void; onMissed?: () => void }) {
  const data = useAppData()
  const [add, setAdd] = useState(false)
  const [log, setLog] = useState(false)
  const today = todayKey()
  const tasks = plan ? currentTasks(plan, data.planTasks).filter((t) => t.date === date) : data.planTasks.filter((t) => !t.planId && t.date === date)
  const overdue = plan && date === today ? overdueTasks(plan, data.planTasks, today) : []
  const fig = plan ? dayFigures(plan, data.planTasks, data.sessions, date, date, today)[0] : undefined
  const planned = tasks.filter((t) => t.status !== 'skipped').reduce((n, t) => n + t.estimateMin, 0)
  const done = tasks.reduce((n, t) => n + Math.min(t.doneMin, t.estimateMin), 0)
  const actualByTask = new Map<string, number>()
  for (const s of data.sessions) if (s.taskId) actualByTask.set(s.taskId, (actualByTask.get(s.taskId) ?? 0) + s.minutes)
  const actual = data.sessions.filter((s) => s.date === date && (plan ? s.planId === plan.id : !s.planId)).reduce((n, s) => n + s.minutes, 0)
  const capacity = fig?.capacityMin ?? 0
  const br = plan?.breaks.find((b) => date >= b.start && date <= b.end)
  const state = plan ? (isPausedOn(plan, date) ? 'paused' : fig?.state) : undefined

  return (
    <div className="space-y-3">
      <Nav label={`${fmtWeekday(date)} ${fmtDay(date)}`} date={date} onDate={setDate} onPrev={() => setDate(addDays(date, -1))} onNext={() => setDate(addDays(date, 1))} onToday={() => setDate(today)} />
      <div className="grid grid-cols-3 gap-3 rounded-md border border-zinc-800 bg-zinc-900 p-3 sm:grid-cols-6">
        <Metric label="Target" value={fmtH(planned)} />
        <Metric label="Completed" value={fmtH(done)} />
        <Metric label="Remaining" value={fmtH(Math.max(0, planned - done))} />
        <Metric label="Actually studied" value={fmtH(actual)} />
        {plan && <Metric label="Available" value={fmtH(capacity)} tone={planned > capacity && state === 'study' ? 'bad' : undefined} />}
        {plan && <Metric label="Free" value={fmtH(Math.max(0, capacity - planned))} />}
      </div>
      {plan && planned > 0 && <ProgressBar value={planned ? (done / planned) * 100 : 0} label="Day completed" />}
      {state && STATE_NOTE[state] && (
        <p className={`rounded-md border px-3 py-1.5 text-[12.5px] ${state === 'break' || state === 'paused' ? 'hatch border-zinc-700 text-zinc-300' : 'border-zinc-800 text-zinc-400'}`}>
          {STATE_NOTE[state]}{br?.label ? ` ${br.label}.` : ''}
        </p>
      )}
      {plan?.availability.slots && <p className="flex items-center gap-1.5 text-[12.5px] text-zinc-500"><Clock size={12} /> Preferred study times: {plan.availability.slots}</p>}

      {overdue.length > 0 && (
        <section className="rounded-md border border-bad/50">
          <div className="flex flex-wrap items-center gap-2 border-b border-bad/40 bg-bad/10 px-3 py-1.5">
            <TriangleAlert size={14} className="text-bad" />
            <h3 className="text-[13px] font-semibold text-zinc-100">Overdue: {overdue.length} tasks, {fmtH(overdue.reduce((n, t) => n + t.estimateMin - t.doneMin, 0))}</h3>
            {onMissed && <Button size="sm" className="ml-auto" onClick={onMissed}>Handle missed work</Button>}
          </div>
          <ul className="divide-y divide-zinc-800">{overdue.map((t) => <TaskRow key={t.id} t={t} showDate actualMin={actualByTask.get(t.id)} />)}</ul>
        </section>
      )}

      <section className="card">
        <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-1.5">
          <h3 className="section-title flex-1">{tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}` : 'Nothing scheduled'}</h3>
          <Button size="sm" variant="ghost" icon={<Clock size={13} />} onClick={() => setLog(true)}>Log time</Button>
          <Button size="sm" icon={<Plus size={13} />} onClick={() => setAdd(true)}>New task</Button>
        </div>
        {tasks.length ? (
          <ul className="divide-y divide-zinc-800">{tasks.map((t) => <TaskRow key={t.id} t={t} actualMin={actualByTask.get(t.id)} />)}</ul>
        ) : (
          <p className="px-3 py-4 text-[13px] text-zinc-500">{plan ? 'No study is planned for this day.' : 'No activities outside plans on this day.'}</p>
        )}
      </section>
      <AddTaskDialog open={add} onClose={() => setAdd(false)} planId={plan?.id} date={date} />
      <LogTimeDialog open={log} onClose={() => setLog(false)} planId={plan?.id} />
    </div>
  )
}

/** Seven days side by side: each day's target, what is done, and its tasks; drag a task to another day to move it. */
export function WeekView({ plan, anchor, setAnchor, onOpenDay }: { plan: StudyPlan; anchor: string; setAnchor: (d: string) => void; onOpenDay: (d: string) => void }) {
  const data = useAppData()
  const subjects = useSubjects()
  const toast = useToast()
  const today = todayKey()
  const ws = weekStart(anchor)
  const days = dayFigures(plan, data.planTasks, data.sessions, ws, addDays(ws, 6), today)
  const wk = weekFigures(plan, data.planTasks, data.sessions, ws, today)
  const tasks = currentTasks(plan, data.planTasks).filter((t) => t.date >= ws && t.date <= addDays(ws, 6))
  const [over, setOver] = useState<string | null>(null)
  const onDrop = (e: DragEvent, d: string) => {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/task')
    const t = tasks.find((x) => x.id === id)
    if (t && t.date !== d) {
      moveTask(id, d, 'Moved in the week view')
      toast(`Moved to ${fmtWeekday(d)} ${fmtDay(d)}`)
    }
  }
  const subjTotal = [...wk.bySubject.values()].reduce((n, v) => n + v.plannedMin, 0)

  return (
    <div className="space-y-3">
      <Nav label={`Week of ${fmtDay(ws)}`} date={anchor} onDate={setAnchor} onPrev={() => setAnchor(addDays(ws, -7))} onNext={() => setAnchor(addDays(ws, 7))} onToday={() => setAnchor(today)} />
      <div className="grid grid-cols-3 gap-3 rounded-md border border-zinc-800 bg-zinc-900 p-3 sm:grid-cols-6">
        <Metric label="Planned" value={fmtH(wk.plannedMin)} />
        <Metric label="Completed" value={fmtH(wk.doneMin)} />
        <Metric label="Remaining" value={fmtH(Math.max(0, wk.plannedMin - wk.doneMin))} />
        <Metric label="Actually studied" value={fmtH(wk.actualMin)} />
        <Metric label="Available" value={fmtH(wk.capacityMin)} />
        <div>
          <div className="text-[12px] text-zinc-500">Week completed</div>
          <div className="flex items-center gap-2"><span className="num text-[14px] font-semibold text-zinc-100">{wk.pct}%</span><ProgressBar value={wk.pct} label="Week completed" /></div>
        </div>
      </div>
      {subjTotal > 0 && (
        <div>
          <div className="flex h-2 overflow-hidden rounded-sm" role="img" aria-label="Planned time by subject this week">
            {[...wk.bySubject.entries()].map(([id, v]) => <span key={id} style={{ width: `${(v.plannedMin / subjTotal) * 100}%`, background: subjects.find((s) => s.id === id)?.color ?? '#7a716b' }} className="border-r-2 border-zinc-950 last:border-r-0" />)}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-zinc-400">
            {[...wk.bySubject.entries()].map(([id, v]) => <span key={id} className="num">{subjects.find((s) => s.id === id)?.short ?? 'Other'} {fmtH(v.plannedMin)}{v.doneMin ? ` (${Math.round((v.doneMin / v.plannedMin) * 100)}% done)` : ''}</span>)}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-1.5 md:grid-cols-7">
        {days.map((d) => {
          const ts = tasks.filter((t) => t.date === d.date)
          const blocked = d.state === 'break' || d.state === 'paused' || isPausedOn(plan, d.date)
          return (
            <div
              key={d.date}
              onDragOver={(e) => { e.preventDefault(); setOver(d.date) }}
              onDragLeave={() => setOver((o) => (o === d.date ? null : o))}
              onDrop={(e) => onDrop(e, d.date)}
              className={`flex min-h-32 flex-col rounded-md border ${over === d.date ? 'border-accent-500 bg-accent-600/10' : d.date === today ? 'border-accent-700' : 'border-zinc-800'} ${blocked ? 'hatch' : 'bg-zinc-900'}`}
            >
              <button type="button" onClick={() => onOpenDay(d.date)} className="flex flex-col items-start border-b border-zinc-800 px-2 py-1 text-left hover:bg-white/[0.03]"
                title={`${fmtH(d.plannedMin)} planned of ${fmtH(d.capacityMin)} available`}>
                <span className={`text-[12.5px] whitespace-nowrap font-semibold ${d.date === today ? 'text-accent-300' : 'text-zinc-200'}`}>{fmtWeekday(d.date)} {Number(d.date.slice(8))}</span>
                <span className={`num text-[12px] whitespace-nowrap ${d.plannedMin > d.capacityMin && !blocked ? 'text-bad' : 'text-zinc-500'}`}>{fmtH(d.plannedMin)} of {fmtH(d.capacityMin)}</span>
              </button>
              <ul className="flex-1 space-y-1 p-1">
                {ts.map((t) => (
                  <li key={t.id} draggable={t.status !== 'done'} onDragStart={(e) => e.dataTransfer.setData('text/task', t.id)}
                    className={`cursor-grab rounded-sm border-l-2 bg-zinc-950/70 px-1.5 py-1 text-[12px] leading-tight active:cursor-grabbing ${t.status === 'done' ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}
                    style={{ borderLeftColor: subjects.find((s) => s.id === t.subjectId)?.color ?? '#7a716b' }} title={`${t.title}${t.detail ? `: ${t.detail}` : ''}, ${fmtH(t.estimateMin)}. Drag to another day to move it.`}>
                    <span className="line-clamp-2">{t.title}</span>
                    <span className="num text-zinc-500">{fmtH(t.estimateMin)}{t.status === 'partial' ? `, ${Math.round((t.doneMin / t.estimateMin) * 100)}%` : ''}</span>
                  </li>
                ))}
                {!ts.length && <li className="px-1 py-1 text-[12px] text-zinc-600">{d.state === 'rest' ? 'Rest day' : d.state === 'break' ? 'Break' : blocked ? 'Paused' : ''}</li>}
              </ul>
              {d.missed && <div className="border-t border-zinc-800 px-2 py-0.5 text-[12px] text-bad">Missed</div>}
            </div>
          )
        })}
      </div>
      <p className="text-[12px] text-zinc-500">Drag a task to another day to move it, or open a day to tick tasks off, record part of one, time it or move it with the keyboard.</p>
    </div>
  )
}

export type { PlanTask }
