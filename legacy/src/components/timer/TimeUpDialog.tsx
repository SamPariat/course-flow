import { useState, type FormEvent } from 'react'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { addMinutes, discardTimer, nextRound, parseLength, roundOf, startBreak } from '../../store/timer'
import { getState } from '../../store/store'
import { fmtHours } from '../../lib/duration'
import { primeSound } from '../../lib/chime'

/** Dispatch on window to show this again after it was put off. */
export const TIME_UP_EVENT = 'sg:time-up'

/** The end of a round (finish, carry on, or take the break) and the end of a break. */
export function TimeUpDialog({ open, onClose, onFinish }: { open: boolean; onClose: () => void; onFinish: () => void }) {
  const toast = useToast()
  const [other, setOther] = useState('')
  useOnOpen(open, () => setOther(''))
  const timer = open ? getState().timer : null
  const round = timer ? roundOf(timer) : undefined
  const resting = round?.phase === 'break'

  const then = (act: () => void) => () => {
    primeSound()
    act()
    onClose()
  }
  const more = (minutes: number) => then(() => addMinutes(minutes))
  const addOther = (e: FormEvent) => {
    e.preventDefault()
    const m = parseLength(other)
    if (m) more(m)()
  }
  const takeBreak = then(() => {
    const s = startBreak()
    if (s && s.minutes > 0) toast(`Recorded ${fmtHours(s.minutes)} of study`, 'success')
  })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={resting ? 'Break is over' : 'Time is up'}
      description={resting ? 'The next round starts when you press.' : timer?.label}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Later</Button>
          {resting ? (
            <>
              <Button onClick={then(() => void discardTimer())}>Stop</Button>
              <Button variant="primary" onClick={then(nextRound)}>Start the next round</Button>
            </>
          ) : (
            <>
              <Button variant={round?.breakMin ? 'secondary' : 'primary'} onClick={() => { onClose(); onFinish() }}>Finish session</Button>
              {!!round?.breakMin && <Button variant="primary" onClick={takeBreak}>Start the {round.breakMin} min break</Button>}
            </>
          )}
        </>
      }
    >
      {resting ? (
        <p className="text-[13px] text-zinc-300">Another {round?.roundMin} minutes when you are ready.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-zinc-300">Not finished? Keep this session going.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={more(5)}>Add 5 min</Button>
            <Button onClick={more(10)}>Add 10 min</Button>
            <form onSubmit={addOther} className="flex items-center gap-2">
              <input className="field num w-20" inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value)} placeholder="min" aria-label="Other minutes" />
              <Button type="submit" disabled={!parseLength(other)}>Add</Button>
            </form>
          </div>
        </div>
      )}
    </Dialog>
  )
}
