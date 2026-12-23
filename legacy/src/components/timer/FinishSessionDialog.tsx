import { useState } from 'react'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Field } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { discardTimer, elapsedMs, finishTimer } from '../../store/timer'
import { recordTaskProgress } from '../../store/planActions'
import { getState } from '../../store/store'
import { fmtH, fmtHours } from '../../lib/duration'
import { awaySince, wasHere } from '../../lib/idle'
import type { PlanTask } from '../../types/models'

type Outcome = 'done' | 'partly' | 'not-yet'

/** Dispatch on window to open the finish dialog from anywhere (quick actions). */
export const FINISH_SESSION_EVENT = 'sg:finish-session'

/**
 * Finishes the running timer. The actual time (editable) is recorded as one study session. When the timer belongs
 * to a planned task, you also say how much of the task's planned work is done: that is recorded separately, so
 * spending 90 minutes on a 60-minute task never counts as 90 minutes of workload.
 */
export function FinishSessionDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [minutes, setMinutes] = useState('')
  const [note, setNote] = useState('')
  const [label, setLabel] = useState('')
  const [task, setTask] = useState<PlanTask | undefined>()
  const [outcome, setOutcome] = useState<Outcome>('done')
  const [pct, setPct] = useState(50)
  const [away, setAway] = useState<{ until: string; all: number }>()
  useOnOpen(open, () => {
    const s = getState()
    const t = s.timer
    const since = awaySince()
    const all = t ? Math.round(elapsedMs(t) / 60000) : 0
    setMinutes(String(t && since ? Math.round(elapsedMs(t, since) / 60000) : all))
    setAway(since ? { until: new Date(since).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), all } : undefined)
    setLabel(t?.label ?? '')
    setNote('')
    const tk = t?.taskId ? s.planTasks.find((x) => x.id === t.taskId) : undefined
    setTask(tk && tk.status !== 'done' && tk.status !== 'skipped' ? tk : undefined)
    setOutcome('done')
    const already = tk && tk.estimateMin ? Math.round((tk.doneMin / tk.estimateMin) * 100) : 0
    setPct(Math.min(95, Math.max(already + 5, Math.round((already + 100) / 2 / 5) * 5)))
  })
  const save = () => {
    const m = Number(minutes)
    const s = finishTimer({ minutes: Number.isFinite(m) && m >= 0 ? m : undefined, note })
    let msg = s && s.minutes > 0 ? `Recorded ${fmtHours(s.minutes)} of study` : 'No time recorded: the session was under a minute'
    if (task) {
      if (outcome === 'done') {
        recordTaskProgress(task.id, task.estimateMin || 1)
        msg += '; task done'
      } else if (outcome === 'partly') {
        recordTaskProgress(task.id, Math.round((task.estimateMin * pct) / 100), { ...(task.partial ?? {}), percent: pct })
        msg += `; task ${pct}% done`
      }
    }
    onClose()
    toast(msg, s && s.minutes > 0 ? 'success' : 'info')
  }
  const alreadyPct = task && task.estimateMin ? Math.round((task.doneMin / task.estimateMin) * 100) : 0
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Finish study session"
      description={label}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => { const undo = discardTimer(); onClose(); toast('Session discarded', 'info', { label: 'Undo', run: undo }) }}>Discard</Button>
          <Button onClick={() => { wasHere(); onClose() }}>Keep running</Button>
          <Button variant="primary" onClick={save}>Record session</Button>
        </>
      }
    >
      <div className="space-y-4">
        {away && (
          <div className="rounded-lg border border-warn/50 bg-warn/10 px-3.5 py-3 text-[13px] text-zinc-200">
            <p>Still studying? The timer ran on after {away.until}, so this is the time up to then.</p>
            <button type="button" className="mt-1 min-h-9 font-medium text-zinc-50 underline underline-offset-4" onClick={() => { setMinutes(String(away.all)); setAway(undefined); wasHere() }}>I was studying: count all {fmtH(away.all)}</button>
          </div>
        )}
        <Field label="Actual study time (minutes)" hint="Counted by the timer. Correct it if you were away.">
          <input className="field num w-32" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^\d]/g, ''))} aria-label="Actual minutes" />
        </Field>
        {task && (
          <fieldset className="space-y-2">
            <legend className="label mb-1">Planned task: {task.title}</legend>
            <p className="hint -mt-1">Estimated {fmtH(task.estimateMin)}{alreadyPct > 0 ? `, ${alreadyPct}% done before this session` : ''}. Progress counts against the estimate, not the time spent.</p>
            {([
              ['done', 'Completed'],
              ['partly', 'Partly done'],
              ['not-yet', 'Not yet: keep it as it is'],
            ] as [Outcome, string][]).map(([v, l]) => (
              <label key={v} className="flex items-center gap-2 text-[13px] text-zinc-200">
                <input type="radio" name="outcome" value={v} checked={outcome === v} onChange={() => setOutcome(v)} className="accent-accent-500" />
                {l}
              </label>
            ))}
            {outcome === 'partly' && (
              <Field label={`Now done: ${pct}% (${fmtH(Math.round((task.estimateMin * pct) / 100))} of ${fmtH(task.estimateMin)})`}>
                <input type="range" min={5} max={95} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="w-full accent-accent-500" aria-label="Percent of the task done" />
              </Field>
            )}
          </fieldset>
        )}
        <Field label="Note (optional)">
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
