import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Field } from '../ui/Primitives'
import { parseLength, rememberChoice, startTimer } from '../../store/timer'
import { getState } from '../../store/store'
import { subjectById, useSubjects } from '../../data/subjects'
import { primeSound } from '../../lib/chime'
import type { SubjectId } from '../../types/models'

const PRESETS = [25, 45, 60]

/** How long, with what break, and on which subject. The last choice comes back selected, so starting again is one click. */
export function StartTimerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const subjects = useSubjects()
  const [pick, setPick] = useState('0')
  const [custom, setCustom] = useState('')
  const [rest, setRest] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [error, setError] = useState('')
  const startButton = useRef<HTMLButtonElement>(null)

  useOnOpen(open, () => {
    const c = getState().prefs.timerChoice
    const minutes = c?.minutes ?? 0
    const preset = minutes === 0 || PRESETS.includes(minutes)
    setPick(preset ? String(minutes) : 'custom')
    setCustom(preset ? '' : String(minutes))
    setRest(c?.breakMin ? String(c.breakMin) : '')
    setSubjectId(subjectById(c?.subjectId)?.id ?? '')
    setError('')
  })
  // Enter starts straight away.
  useEffect(() => {
    if (!open) return
    const id = setTimeout(() => startButton.current?.focus(), 0)
    return () => clearTimeout(id)
  }, [open])

  const start = (e: FormEvent) => {
    e.preventDefault()
    const minutes = pick === 'custom' ? parseLength(custom) : Number(pick)
    if (minutes === undefined) return setError('Type a length from 1 minute to 12 h, like 90 or 1:30.')
    const noBreak = !rest.trim() || rest.trim() === '0'
    const breakMin = noBreak ? 0 : parseLength(rest)
    if (breakMin === undefined && minutes) return setError('Type a break from 1 minute to 12 h, or leave it empty.')
    const subject = subjectById(subjectId as SubjectId)
    rememberChoice({ minutes, breakMin: breakMin ?? 0, subjectId: subject?.id })
    primeSound()
    startTimer({ label: subject ? `${subject.short} study` : 'Study session', subjectId: subject?.id }, { minutes, breakMin: breakMin ?? 0 })
    onClose()
  }

  const choices: [string, string][] = [['0', 'No limit'], ...PRESETS.map((n): [string, string] => [String(n), `${n} min`]), ['custom', 'Custom']]
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Study timer"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button ref={startButton} variant="primary" type="submit" form="start-timer">Start</Button>
        </>
      }
    >
      <form id="start-timer" onSubmit={start} className="space-y-4">
        <fieldset>
          <legend className="label mb-1.5">How long</legend>
          <div className="flex flex-wrap gap-2">
            {choices.map(([v, l]) => (
              <label key={v} className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13px] max-md:min-h-11 ${pick === v ? 'border-accent-500 bg-accent-900 text-zinc-50' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'}`}>
                <input type="radio" name="length" value={v} checked={pick === v} onChange={() => { setPick(v); setError('') }} className="accent-accent-500" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
        {pick === 'custom' && (
          <Field label="Your length" hint="Minutes, or hours:minutes. Up to 12 h.">
            <input className="field num w-32" value={custom} onChange={(e) => { setCustom(e.target.value); setError('') }} placeholder="90 or 1:30" aria-label="Your length" />
          </Field>
        )}
        {pick !== '0' && (
          <Field label="Break in minutes (optional)" hint="The next round starts only when you press it.">
            <input className="field num w-32" inputMode="numeric" value={rest} onChange={(e) => { setRest(e.target.value); setError('') }} aria-label="Break in minutes" />
          </Field>
        )}
        <Field label="Subject (optional)">
          <select className="field" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject">
            <option value="">No subject</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        {error && <p role="alert" className="text-[12.5px] text-accent-300">{error}</p>}
      </form>
    </Dialog>
  )
}
