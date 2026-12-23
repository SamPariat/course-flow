import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import type { Availability, BreakMode, PlanScope, ResumeMode, SchedulePrefs, StudyPlan } from '../../types/models'
import { useAppData } from '../../store/store'
import {
  addBreak, applyMoveOverdue, logMissed, applyReplan, continuePlan, duplicatePlan, nextStudyDay, pausePlan, pausedDays, previewMoveOverdue,
  previewNewVersion, previewReplan, previewResume, removeBreak, renamePlan, restartPlan, resumeDeadline, resumePlan, scopeSubjects, updatePlanConfig,
} from '../../store/planActions'
import { overdueTasks } from '../../lib/planStats'
import { daysBetween, endFor } from '../../lib/schedule'
import { addDays, fmtDay, fmtWeekday, todayKey } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { Dialog, useConfirm, useOnOpen } from '../ui/Dialog'
import { Button, IconButton } from '../ui/Button'
import { Field, Tabs } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { FeasibilityPanel } from './FeasibilityPanel'
import { AvailabilityFields, DurationPicker, PrefsFields, ScopePicker, addPerDay } from './PlanFields'

function Choice<T extends string>({ value, current, onPick, title, children }: { value: T; current: T; onPick: (v: T) => void; title: string; children?: ReactNode }) {
  const on = value === current
  return (
    <label className={`block cursor-pointer rounded-md border px-3 py-2 ${on ? 'border-accent-600 bg-accent-600/10' : 'border-zinc-800 hover:border-zinc-700'}`}>
      <span className="flex items-start gap-2">
        <input type="radio" className="mt-1 accent-accent-500" checked={on} onChange={() => onPick(value)} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium text-zinc-100">{title}</span>
          {children && <span className="mt-0.5 block text-[12.5px] text-zinc-400">{children}</span>}
        </span>
      </span>
    </label>
  )
}

/* ----------------------------------------------------------------- pause */

export function PauseDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<'one' | 'days' | 'until' | 'open'>('one')
  const [days, setDays] = useState('3')
  const [until, setUntil] = useState(addDays(todayKey(), 6))
  const [reason, setReason] = useState('')
  useOnOpen(open, () => { setMode('one'); setDays('3'); setUntil(addDays(todayKey(), 6)); setReason('') })
  const save = () => {
    if (mode === 'one') pausePlan(plan.id, { days: 1, reason })
    else if (mode === 'days') pausePlan(plan.id, { days: Math.max(1, Number(days) || 1), reason })
    else if (mode === 'until') pausePlan(plan.id, { until, reason })
    else pausePlan(plan.id, { reason })
    toast('Plan paused. Nothing becomes overdue while it is paused.', 'info')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title={`Pause ${plan.name}`} description="Completed work and study time are kept. Scheduled work on paused days does not become overdue, and the plan's dates stay as they are until you resume." size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Pause plan</Button></>}>
      <div className="space-y-2">
        <Choice value="one" current={mode} onPick={setMode} title="For today only" />
        <Choice value="days" current={mode} onPick={setMode} title="For a number of days">
          <input className="field num mt-1 w-20" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, ''))} onFocus={() => setMode('days')} aria-label="Days to pause" /> days from today
        </Choice>
        <Choice value="until" current={mode} onPick={setMode} title="Until a date">
          <input type="date" className="field mt-1 w-44" min={todayKey()} value={until} onChange={(e) => e.target.value && setUntil(e.target.value)} onFocus={() => setMode('until')} aria-label="Pause until" />
        </Choice>
        <Choice value="open" current={mode} onPick={setMode} title="Until I resume it" />
        <Field label="Reason (optional)"><input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Fever" /></Field>
      </div>
    </Dialog>
  )
}

/* ---------------------------------------------------------------- resume */

export function ResumeDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<ResumeMode>('shift')
  const [date, setDate] = useState(todayKey())
  const [days, setDays] = useState(30)
  useOnOpen(open, () => { setMode('shift'); setDate(addDays(todayKey(), 1)); setDays(30) })
  const today = todayKey()
  const gap = pausedDays(plan, today)
  const preview = useMemo(() => (open && (mode === 'keep' || mode === 'duration') ? previewResume(plan.id, mode, { days }) : undefined), [open, mode, days, plan])
  const save = () => {
    resumePlan(plan.id, mode, { date: mode === 'from-date' ? date : undefined, days })
    toast('Plan resumed')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title={`Resume ${plan.name}`} description={`Paused for ${gap} day${gap === 1 ? '' : 's'}. Completed work is never scheduled again.`} size="lg"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Resume</Button></>}>
      <div className="space-y-2">
        <Choice value="shift" current={mode} onPick={setMode} title="Continue with the schedule shifted">
          Remaining tasks move forward by {gap} day{gap === 1 ? '' : 's'}; the expected end moves to {fmtDay(resumeDeadline(plan, 'shift'))}.
        </Choice>
        <Choice value="keep" current={mode} onPick={setMode} title={`Keep the deadline (${fmtDay(plan.currentEnd)})`}>
          The remaining work is spread over the days left before it. You will be warned if that needs more time a day.
        </Choice>
        <Choice value="from-date" current={mode} onPick={setMode} title="Resume from a date">
          <input type="date" className="field mt-1 w-44" min={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} onFocus={() => setMode('from-date')} aria-label="Resume on" />
          <span className="mt-1 block">Remaining tasks move forward to start then; the expected end becomes {fmtDay(resumeDeadline(plan, 'from-date', { date }))}.</span>
        </Choice>
        <Choice value="duration" current={mode} onPick={setMode} title="Resume with a new duration">
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            {[7, 15, 30].map((n) => <button key={n} type="button" onClick={() => { setMode('duration'); setDays(n) }} className={`h-7 rounded-md border px-2 text-[12.5px] ${days === n ? 'border-accent-600 bg-accent-600/15 text-zinc-50' : 'border-zinc-700'}`}>{n} days</button>)}
            <input className="field num h-7 w-20 text-[12.5px]" inputMode="numeric" value={days} onFocus={() => setMode('duration')} onChange={(e) => setDays(Math.max(1, Number(e.target.value.replace(/[^\d]/g, '')) || 1))} aria-label="New duration in days" /> days from today, to {fmtDay(endFor(today, days))}
          </span>
        </Choice>
        {preview && <div className="pt-2"><FeasibilityPanel sim={preview.sim} end={preview.end} showFirstDays={false} /></div>}
      </div>
    </Dialog>
  )
}

/* ----------------------------------------------------------------- breaks */

const MODE_TEXT: Record<BreakMode, string> = {
  extend: 'Extend the deadline by the study days the break takes',
  buffer: 'Use buffer days (the deadline stays)',
  compensate: 'Make up the time with extra study on other days (the deadline stays)',
}

export function BreaksDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [start, setStart] = useState(todayKey())
  const [end, setEnd] = useState(todayKey())
  const [label, setLabel] = useState('')
  const [mode, setMode] = useState<BreakMode>('extend')
  useOnOpen(open, () => { setStart(addDays(todayKey(), 1)); setEnd(addDays(todayKey(), 1)); setLabel(''); setMode(plan.availability.bufferDays ? 'buffer' : 'extend') })
  const add = () => {
    if (end < start) return toast('The break ends before it starts', 'error')
    const before = plan.currentEnd
    addBreak(plan.id, { start, end, label, mode })
    toast(mode === 'extend' ? `Break added. Remaining work re-planned${before ? '; the deadline moved' : ''}.` : 'Break added. Remaining work re-planned around it.')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Planned breaks" description="Days with no study: holidays, trips, exams in other subjects. Breaks never count as missed days." size="md"
      footer={<><Button onClick={onClose}>Close</Button><Button variant="primary" onClick={add}>Add break</Button></>}>
      <div className="space-y-3">
        {plan.breaks.length > 0 && (
          <ul className="divide-y divide-zinc-800 rounded-md border border-zinc-800">
            {plan.breaks.map((b) => (
              <li key={b.id} className="row px-3">
                <span className="flex-1 text-zinc-200">{fmtDay(b.start)}{b.end !== b.start ? ` to ${fmtDay(b.end)}` : ''}{b.label ? `: ${b.label}` : ''}</span>
                <span className="text-[12px] text-zinc-500">{b.mode === 'extend' ? 'extends deadline' : b.mode === 'buffer' ? 'uses buffer' : 'made up'}</span>
                <IconButton size="sm" label="Remove break" onClick={async () => { if (await confirm({ title: 'Remove this break?', message: 'The remaining work is re-planned without it.', confirmLabel: 'Remove' })) { removeBreak(plan.id, b.id); toast('Break removed') } }}><Trash2 size={13} /></IconButton>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="First day"><input type="date" className="field" value={start} onChange={(e) => { if (e.target.value) { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value) } }} /></Field>
          <Field label="Last day"><input type="date" className="field" min={start} value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} /></Field>
          <Field label="Label (optional)"><input className="field" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Diwali, trip…" /></Field>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="label">The time it takes away</legend>
          {(Object.keys(MODE_TEXT) as BreakMode[]).map((m) => (
            <label key={m} className="flex items-start gap-2 text-[13px] text-zinc-300">
              <input type="radio" className="mt-1 accent-accent-500" checked={mode === m} onChange={() => setMode(m)} disabled={m === 'buffer' && !plan.availability.bufferDays} />
              <span>{MODE_TEXT[m]}{m === 'buffer' && ` (${plan.availability.bufferDays} buffer day${plan.availability.bufferDays === 1 ? '' : 's'} set)`}{m === 'compensate' && !plan.availability.maxDailyMin ? '. Each day gets up to double its usual time; set a daily maximum to limit this.' : ''}</span>
            </label>
          ))}
        </fieldset>
        <p className="hint">Weekly rest days are set with each weekday's study time (0 means rest).</p>
      </div>
    </Dialog>
  )
}

/* ---------------------------------------------------------------- missed */

type MissedOpt = 'next-day' | 'spread-week' | 'custom-date' | 'recalculate' | 'keep-deadline'

export function MissedDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const data = useAppData()
  const toast = useToast()
  const today = todayKey()
  const [opt, setOpt] = useState<MissedOpt>('next-day')
  const [date, setDate] = useState(addDays(today, 1))
  useOnOpen(open, () => { setOpt('next-day'); setDate(addDays(today, 1)) })
  const overdue = overdueTasks(plan, data.planTasks, today)
  const minutes = overdue.reduce((n, t) => n + t.estimateMin - t.doneMin, 0)
  const move = useMemo(() => (open && (opt === 'next-day' || opt === 'spread-week' || opt === 'custom-date') ? previewMoveOverdue(plan.id, opt, date) : undefined), [open, opt, date, plan, data.planTasks])
  const re = useMemo(() => (open && (opt === 'recalculate' || opt === 'keep-deadline') ? previewReplan(plan.id, { end: opt === 'keep-deadline' ? plan.originalEnd : plan.currentEnd }) : undefined), [open, opt, plan, data.planTasks])
  const apply = () => {
    logMissed(plan.id, overdue, opt)
    if (move) {
      applyMoveOverdue(plan.id, move.moves, opt === 'spread-week' ? 'Missed work spread over the week' : 'Missed work moved')
      toast(`Moved ${move.moves.length} tasks`)
    } else if (re) {
      applyReplan(plan.id, re, { end: re.end })
      toast('Remaining schedule recalculated')
    }
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Missed work" description={`${overdue.length} unfinished tasks from earlier days (${fmtH(minutes)}). They stay pending until you decide; nothing is marked done for you.`} size="lg"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={apply} disabled={!overdue.length}>Apply</Button></>}>
      <div className="space-y-2">
        <Choice value="next-day" current={opt} onPick={setOpt} title={`Move to the next study day (${fmtWeekday(nextStudyDay(plan, today))} ${fmtDay(nextStudyDay(plan, today))})`} />
        <Choice value="spread-week" current={opt} onPick={setOpt} title="Spread it across the coming week">Each task goes to the day with the most free time.</Choice>
        <Choice value="custom-date" current={opt} onPick={setOpt} title="Move to a date">
          <input type="date" className="field mt-1 w-44" min={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} onFocus={() => setOpt('custom-date')} aria-label="Move to date" />
        </Choice>
        <Choice value="recalculate" current={opt} onPick={setOpt} title="Recalculate the remaining schedule">All unfinished work is planned again from today to the current deadline ({fmtDay(plan.currentEnd)}).</Choice>
        <Choice value="keep-deadline" current={opt} onPick={setOpt} title={`Keep the original deadline (${fmtDay(plan.originalEnd)})`}>As above, fitted before the original deadline if it can be.</Choice>
        {move && (
          <div className={`rounded-md border px-3 py-2 text-[12.5px] ${move.overloaded.length ? 'border-amber-600/60 bg-amber-600/10 text-warn' : 'border-zinc-800 text-zinc-400'}`}>
            {move.overloaded.length
              ? <>This puts more work than your available time on {move.overloaded.map((d) => `${fmtDay(d)} (${fmtH(move.load[d].planned)} for ${fmtH(move.load[d].capacity)})`).join(', ')}. Consider spreading it or recalculating instead.</>
              : `${move.moves.length} tasks move; no day goes over its available time.`}
          </div>
        )}
        {re && <FeasibilityPanel sim={re.sim} end={re.end} showFirstDays={false} />}
      </div>
    </Dialog>
  )
}

/* ------------------------------------------------------ restart / continue */

export function ResetDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [kind, setKind] = useState<'continue' | 'restart'>('continue')
  const [start, setStart] = useState(todayKey())
  const [days, setDays] = useState(plan.durationDays)
  const [sure, setSure] = useState(false)
  useOnOpen(open, () => { setKind('continue'); setStart(todayKey()); setDays(plan.durationDays); setSure(false) })
  const end = endFor(start, days)
  const sim = useMemo(() => (open ? previewNewVersion(plan.id, kind, start, end) : undefined), [open, kind, start, end, plan])
  const apply = () => {
    if (kind === 'restart') restartPlan(plan.id, { start, durationDays: days })
    else continuePlan(plan.id, { start, end })
    toast(kind === 'restart' ? 'Plan restarted as a new version' : 'Continuing with the remaining workload')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Restart or continue" description="Either way a new version of the plan begins. The current version, its completed work and all study records stay in the plan's history." size="lg"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant={kind === 'restart' ? 'danger' : 'primary'} disabled={kind === 'restart' && !sure} onClick={apply}>{kind === 'restart' ? 'Restart plan' : 'Continue plan'}</Button></>}>
      <div className="space-y-3">
        <Choice value="continue" current={kind} onPick={setKind} title="Continue with the remaining workload">Completed work is kept and counted; only unfinished work is scheduled, from the new start date.</Choice>
        <Choice value="restart" current={kind} onPick={setKind} title="Restart from the beginning">Everything in the plan's selection is scheduled again from zero. Progress in the new version starts at 0%. Subjects, topics, resources and your study history are not touched.</Choice>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => setStart(plan.originalStart)}>Use the original start ({fmtDay(plan.originalStart)})</Button>
          <Button size="sm" variant="ghost" onClick={() => setDays(plan.durationDays)}>Use the same duration ({plan.durationDays} days)</Button>
        </div>
        <DurationPicker start={start} days={days} onChange={(s, d) => { setStart(s); setDays(d) }} />
        {sim && <FeasibilityPanel sim={sim} end={end} onUseDays={setDays} showFirstDays={false} />}
        {kind === 'restart' && (
          <label className="flex items-start gap-2 rounded-md border border-bad/50 bg-bad/10 px-3 py-2 text-[13px] text-zinc-200">
            <input type="checkbox" className="mt-0.5 accent-accent-500" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            I understand the new version starts from zero. The current version stays in history.
          </label>
        )}
      </div>
    </Dialog>
  )
}

/* -------------------------------------------------------------- duplicate */

export function DuplicateDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [o, setO] = useState({ name: '', start: todayKey(), scope: true, availability: true, prefs: true, duration: true, durationDays: plan.durationDays })
  useOnOpen(open, () => setO({ name: `${plan.name} (copy)`, start: todayKey(), scope: true, availability: true, prefs: true, duration: true, durationDays: plan.durationDays }))
  const save = () => {
    const id = duplicatePlan(plan.id, o)
    toast('Plan duplicated with a fresh schedule')
    onClose()
    if (id) navigate(`/planner/${id}`)
  }
  const box = (k: 'scope' | 'availability' | 'prefs' | 'duration', text: string) => (
    <label className="flex items-center gap-2 text-[13px] text-zinc-300"><input type="checkbox" className="accent-accent-500" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} /> {text}</label>
  )
  return (
    <Dialog open={open} onClose={onClose} title="Duplicate plan" description="A new, independent plan with a freshly generated schedule. Completed progress is not copied." size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Duplicate</Button></>}>
      <div className="space-y-3">
        <Field label="Name"><input className="field" value={o.name} onChange={(e) => setO({ ...o, name: e.target.value })} /></Field>
        <Field label="Start date"><input type="date" className="field w-44" value={o.start} onChange={(e) => e.target.value && setO({ ...o, start: e.target.value })} /></Field>
        <div className="space-y-1.5">
          {box('scope', 'Copy the subjects and topics')}
          {box('availability', 'Copy the availability settings')}
          {box('duration', `Copy the duration (${plan.durationDays} days)`)}
          {box('prefs', 'Copy the scheduling preferences')}
        </div>
        {!o.duration && <Field label="Duration (days)"><input className="field num w-24" inputMode="numeric" value={o.durationDays} onChange={(e) => setO({ ...o, durationDays: Math.max(1, Number(e.target.value.replace(/[^\d]/g, '')) || 1) })} /></Field>}
        {!o.scope && <p className="hint">Without the subjects the copy starts empty; choose its subjects in its settings.</p>}
      </div>
    </Dialog>
  )
}

/* -------------------------------------------------------------- settings */

export function PlanSettingsDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [tab, setTab] = useState<'scope' | 'time' | 'prefs'>('time')
  const [name, setName] = useState(plan.name)
  const [scope, setScope] = useState<PlanScope>(plan.scope)
  const [availability, setAvailability] = useState<Availability>(plan.availability)
  const [prefs, setPrefs] = useState<SchedulePrefs>(plan.prefs)
  useOnOpen(open, () => { setTab('time'); setName(plan.name); setScope(plan.scope); setAvailability(plan.availability); setPrefs(plan.prefs) })
  const changed = JSON.stringify([scope, availability, prefs]) !== JSON.stringify([plan.scope, plan.availability, plan.prefs])
  const pv = useMemo(() => (open && changed && plan.status !== 'draft' ? previewReplan(plan.id, { override: { scope, availability, prefs } }) : undefined), [open, changed, scope, availability, prefs, plan])
  const save = (replanToo: boolean) => {
    renamePlan(plan.id, name)
    updatePlanConfig(plan.id, { scope, availability, prefs })
    if (replanToo && pv) applyReplan(plan.id, pv)
    toast(replanToo ? 'Saved, and the remaining work re-planned' : 'Settings saved')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Plan settings" size="xl"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button onClick={() => save(false)}>Save only</Button>
          {plan.status !== 'draft' && <Button variant="primary" disabled={!changed} onClick={() => save(true)}>Save and re-plan remaining work</Button>}
        </>
      }>
      <div className="space-y-3">
        <Field label="Name"><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'time', label: 'Availability' }, { value: 'scope', label: 'Subjects and topics' }, { value: 'prefs', label: 'Preferences' }]} />
        {tab === 'time' && <AvailabilityFields value={availability} onChange={setAvailability} />}
        {tab === 'scope' && <ScopePicker scope={scope} onChange={setScope} />}
        {tab === 'prefs' && <PrefsFields value={prefs} onChange={setPrefs} subjects={scopeSubjects(scope)} />}
        {pv ? (
          <div className="border-t border-zinc-800 pt-3">
            <h3 className="section-title mb-2">If you re-plan the remaining work from today</h3>
            <FeasibilityPanel sim={pv.sim} end={pv.end} onAddPerDay={(m) => setAvailability((a) => addPerDay(a, m))} showFirstDays={false} />
            <p className="hint mt-2">Completed work, tasks you moved or added by hand, and revision already scheduled stay where they are. Saving without re-planning keeps today's schedule.</p>
          </div>
        ) : plan.status !== 'draft' && <p className="hint">Change something to see how the remaining schedule would look.</p>}
      </div>
    </Dialog>
  )
}

/* -------------------------------------------------------------- deadline */

export function DeadlineDialog({ plan, open, onClose }: { plan: StudyPlan; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [end, setEnd] = useState(plan.currentEnd)
  useOnOpen(open, () => setEnd(plan.currentEnd))
  const pv = useMemo(() => (open ? previewReplan(plan.id, { end }) : undefined), [open, end, plan])
  return (
    <Dialog open={open} onClose={onClose} title="Change the deadline" description={`The original deadline (${fmtDay(plan.originalEnd)}) is kept for comparison. The workload itself does not change.`} size="lg"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { if (pv) applyReplan(plan.id, pv, { end }); toast(`Deadline set to ${fmtDay(end)}`); onClose() }}>Set deadline and re-plan</Button></>}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="New deadline"><input type="date" className="field w-44" min={todayKey()} value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} /></Field>
          <p className="pb-1.5 text-[12.5px] text-zinc-400">{daysBetween(plan.currentStart, end)} days from the plan start.</p>
        </div>
        {pv && <FeasibilityPanel sim={pv.sim} end={end} onUseDays={(d) => setEnd(endFor(todayKey(), d))} showFirstDays={false} />}
      </div>
    </Dialog>
  )
}
