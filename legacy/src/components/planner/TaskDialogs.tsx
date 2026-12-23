import { useState } from 'react'
import type { ActivityKind, ID, PlanTask } from '../../types/models'
import { getState, useAppData } from '../../store/store'
import { addTask, editTask, editTaskEstimate, moveTask, recordTaskProgress } from '../../store/planActions'
import { logSession } from '../../store/timer'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Field, Select } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { LocationFields, type Location } from '../common/LocationFields'
import { KIND_ONE, KINDS, parseKey } from '../../lib/workload'
import { fmtH, hmToMin, minToHM } from '../../lib/duration'
import { fmtDay, todayKey } from '../../lib/dates'

/**
 * Partial completion: how much of the session's estimated workload is done, as a percentage, or (for lectures,
 * reading and question sets) as videos watched, pages read or questions attempted; optionally with the actual time.
 */
export function ProgressDialog({ task, open, onClose }: { task?: PlanTask; open: boolean; onClose: () => void }) {
  const data = useAppData()
  const toast = useToast()
  const [pct, setPct] = useState(0)
  const [count, setCount] = useState('')
  const [actual, setActual] = useState('')
  const res = task?.resourceId ? data.resources.find((r) => r.id === task.resourceId) : undefined
  const unit = res?.type === 'questions' && res.questions ? { label: 'Questions attempted', of: res.questions, key: 'questions' as const }
    : (res?.type === 'book' || res?.type === 'reading' || res?.type === 'pdf') && res.pages ? { label: 'Pages read', of: res.pages, key: 'pages' as const }
    : undefined
  useOnOpen(open, () => {
    setPct(task ? Math.round((task.doneMin / Math.max(1, task.estimateMin)) * 100) : 0)
    setCount(task?.partial?.pages ? String(task.partial.pages) : task?.partial?.questions ? String(task.partial.questions) : '')
    setActual('')
  })
  if (!task) return null
  const doneMin = Math.round((task.estimateMin * pct) / 100)
  const save = () => {
    const extra = unit && count ? { [unit.key]: Number(count) } : {}
    recordTaskProgress(task.id, doneMin, { percent: pct, ...extra })
    const a = hmToMin(actual)
    if (actual.trim() && a) logSession({ planId: task.planId, taskId: task.id, subjectId: task.subjectId, topicId: task.topicId, label: task.title, date: todayKey(), minutes: a })
    toast(pct >= 100 ? 'Marked done' : pct > 0 ? `Recorded ${pct}% done` : 'Progress cleared')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Record progress" description={`${task.title}${task.detail ? `: ${task.detail}` : ''}`} size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <Field label={`Done: ${pct}% (${fmtH(doneMin)} of ${fmtH(task.estimateMin)})`}>
          <input type="range" min={0} max={100} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="w-full accent-accent-500" aria-label="Percent done" />
        </Field>
        {unit && (
          <Field label={`${unit.label} (of ${unit.of} in this resource)`}>
            <input className="field num w-28" inputMode="numeric" value={count} onChange={(e) => {
              const v = e.target.value.replace(/[^\d]/g, '')
              setCount(v)
              // This session covers its share of the resource; count against that share.
              const share = res?.durationMin ? task.estimateMin / res.durationMin : 1
              if (v) setPct(Math.min(100, Math.round(((Number(v) / unit.of) / share) * 100 / 5) * 5))
            }} />
          </Field>
        )}
        <Field label="Actual time spent (optional, h:mm)" hint="Recorded separately as a study session; it does not change the workload.">
          <input className="field num w-28" value={actual} onChange={(e) => setActual(e.target.value)} placeholder="0:45" />
        </Field>
      </div>
    </Dialog>
  )
}

export function MoveDialog({ task, open, onClose }: { task?: PlanTask; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [date, setDate] = useState('')
  useOnOpen(open, () => setDate(task?.date ?? todayKey()))
  if (!task) return null
  return (
    <Dialog open={open} onClose={onClose} title="Move to another day" description={task.title} size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { moveTask(task.id, date, 'Moved by hand'); toast(`Moved to ${fmtDay(date)}`); onClose() }}>Move</Button></>}>
      <Field label="Date" hint="A moved task stays on its new day when the plan is re-planned.">
        <input type="date" className="field w-48" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </Field>
    </Dialog>
  )
}

export function EstimateDialog({ task, open, onClose }: { task?: PlanTask; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [v, setV] = useState('')
  useOnOpen(open, () => setV(task ? minToHM(task.estimateMin) : ''))
  if (!task) return null
  const save = () => {
    const m = hmToMin(v)
    if (!m) return toast('Enter a duration as h:mm', 'error')
    editTaskEstimate(task.id, m)
    toast(`Duration set to ${fmtH(m)}`)
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Change this session's duration" description={task.title} size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <Field label="Estimated duration (h:mm)" hint="Changes this scheduled session only. To change the topic or resource estimate for future planning, edit it where it is kept.">
        <input className="field num w-28" value={v} onChange={(e) => setV(e.target.value)} />
      </Field>
    </Dialog>
  )
}

/** A task added by hand to a day: to a plan, or outside any plan. With `task`, edits that task instead. */
export function AddTaskDialog({ open, onClose, planId, date, task }: { open: boolean; onClose: () => void; planId?: ID; date: string; task?: PlanTask }) {
  const toast = useToast()
  const plans = useAppData().plans.filter((p) => p.status === 'active' || p.status === 'paused' || p.id === task?.planId)
  const blank = () =>
    task
      ? { title: task.title, kind: task.kind, dur: minToHM(task.estimateMin), date: task.date, plan: task.planId ?? '', loc: { subjectId: task.subjectId, topicId: task.topicId } as Location }
      : { title: '', kind: 'custom' as ActivityKind, dur: '0:45', date, plan: planId ?? '', loc: {} as Location }
  const [d, setD] = useState(blank)
  useOnOpen(open, () => setD(blank()))
  const save = () => {
    const m = hmToMin(d.dur)
    if (!d.title.trim()) return toast('Name the task', 'error')
    if (!m) return toast('Enter a duration as h:mm', 'error')
    const n = { planId: d.plan || undefined, date: d.date, title: d.title, kind: d.kind, subjectId: d.loc.subjectId, topicId: d.loc.topicId, estimateMin: m }
    if (task) editTask(task.id, n)
    else addTask(n)
    toast(task ? 'Task saved' : 'Task added')
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title={task ? 'Edit task' : 'New task'} size="md"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{task ? 'Save task' : 'Add task'}</Button></>}>
      <div className="space-y-3">
        <Field label="Task" htmlFor="task-title">
          <input id="task-title" className="field" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="e.g. Solve unit 3 exercises" autoFocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Kind">
            <Select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as ActivityKind })}>
              {KINDS.map((k) => <option key={k} value={k}>{KIND_ONE[k]}</option>)}
            </Select>
          </Field>
          <Field label="Duration (h:mm)">
            <input className="field num" value={d.dur} onChange={(e) => setD({ ...d, dur: e.target.value })} />
          </Field>
          <Field label="Date">
            <input type="date" className="field" value={d.date} onChange={(e) => e.target.value && setD({ ...d, date: e.target.value })} />
          </Field>
          <Field label="Plan">
            <Select value={d.plan} onChange={(e) => setD({ ...d, plan: e.target.value })}>
              <option value="">No plan</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        </div>
        <LocationFields value={d.loc} onChange={(loc) => setD({ ...d, loc })} subjectRequired={false} anySubjectLabel="No subject" />
      </div>
    </Dialog>
  )
}

/** Study time entered by hand (actual time). Linked to a task, a topic or nothing. */
export function LogTimeDialog({ open, onClose, task, planId }: { open: boolean; onClose: () => void; task?: PlanTask; planId?: ID }) {
  const toast = useToast()
  const [d, setD] = useState({ dur: '', date: todayKey(), note: '', loc: {} as Location })
  useOnOpen(open, () => setD({ dur: '', date: task?.date && task.date <= todayKey() ? task.date : todayKey(), note: '', loc: { subjectId: task?.subjectId, topicId: task?.topicId } }))
  const save = () => {
    const m = hmToMin(d.dur)
    if (!m) return toast('Enter the time as h:mm', 'error')
    logSession({ planId: task?.planId ?? planId, taskId: task?.id, subjectId: d.loc.subjectId, topicId: d.loc.topicId, label: task?.title ?? 'Study session', date: d.date, minutes: m, note: d.note || undefined })
    toast(`Logged ${fmtH(m)} of study`)
    onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} title="Log study time" description={task ? task.title : 'Time you studied without the timer'} size="sm"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Log time</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Time studied (h:mm)"><input className="field num" value={d.dur} onChange={(e) => setD({ ...d, dur: e.target.value })} placeholder="1:15" autoFocus /></Field>
          <Field label="Date"><input type="date" className="field" value={d.date} max={todayKey()} onChange={(e) => e.target.value && setD({ ...d, date: e.target.value })} /></Field>
        </div>
        {!task && <LocationFields value={d.loc} onChange={(loc) => setD({ ...d, loc })} subjectRequired={false} anySubjectLabel="No subject" className="grid gap-3" />}
        <Field label="Note (optional)"><input className="field" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
        <p className="hint">Actual time is kept apart from the estimated workload: logging time does not mark work as done.</p>
      </div>
    </Dialog>
  )
}

/** Title of the resource or video a task works on, when it still exists. */
export function taskResourceTitle(t: PlanTask): string | undefined {
  if (!t.itemKey) return undefined
  const k = parseKey(t.itemKey)
  const r = k.id ? getState().resources.find((x) => x.id === k.id) : undefined
  if (!r) return undefined
  return k.videoId ? r.videos?.find((v) => v.id === k.videoId)?.title : r.title
}
