import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CircleAlert, HardDrive, Pause, Play, Square, Timer } from 'lucide-react'
import { useStoreStatus } from '../../store/store'
import { discardTimer, elapsedMs, pauseTimer, resumeTimer, roundOf, useTimer } from '../../store/timer'
import { chime, primeSound } from '../../lib/chime'
import { StartTimerDialog } from '../timer/StartTimerDialog'
import { TimeUpDialog, TIME_UP_EVENT } from '../timer/TimeUpDialog'
import { TimerRing } from '../timer/TimerRing'
import { useToast } from '../ui/Toast'
import { fmtClock } from '../../lib/duration'
import { FinishSessionDialog, FINISH_SESSION_EVENT } from '../timer/FinishSessionDialog'
import { SYNC_CONFIGURED } from '../../sync/client'
import { SyncStatusItem } from '../account/SyncStatusItem'
import { Button } from '../ui/Button'

/** Where your work is being kept: this browser, your account, or (a warning) nowhere. */
export function SaveState({ className = '', labelClass = '' }: { className?: string; labelClass?: string }) {
  const s = useStoreStatus()
  if (s.error || !s.persistent)
    return (
      <Link to="/settings#data" className={`flex items-center justify-center gap-2 rounded-md bg-accent-800 text-[12px] text-zinc-100 hover:brightness-110 ${className}`} title={s.error ?? 'Not saving'}>
        <CircleAlert size={15} /> <span>Not saved</span>
      </Link>
    )
  // With account sync, the sync item says where your data is.
  if (SYNC_CONFIGURED) return <SyncStatusItem className={className} labelClass={labelClass} />
  return (
    <span className={`flex items-center justify-center gap-2 text-[12px] text-zinc-500 ${className}`} title="Your data is saved in this browser">
      <HardDrive size={15} /> <span className={labelClass}>Saved in this browser</span>
    </span>
  )
}

// Each end rings once, even if the control is drawn again (focus mode has its own copy).
const rung = new Set<string>()

/** The study timer: start it from any page; while it runs, its time, pause and finish stay in view. */
export function TimerControl() {
  const { timer, ms, running } = useTimer()
  const toast = useToast()
  const [choosing, setChoosing] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [timeUp, setTimeUp] = useState(false)
  const [, wake] = useState(0)
  const round = timer ? roundOf(timer) : undefined
  const resting = round?.phase === 'break'
  const left = round ? Math.max(0, round.limitMs - ms) : undefined
  const ended = left === 0
  const endKey = timer && round ? `${timer.id}:${round.limitMs}` : ''
  const finishOpen = useRef(false)
  finishOpen.current = finishing

  // Quick actions and the dashboard ask for these dialogs with events.
  useEffect(() => {
    const finish = () => {
      if (timer && roundOf(timer)?.phase === 'break') {
        discardTimer()
        toast('Break stopped', 'info')
      } else setFinishing(true)
    }
    const up = () => setTimeUp(true)
    window.addEventListener(FINISH_SESSION_EVENT, finish)
    window.addEventListener(TIME_UP_EVENT, up)
    return () => {
      window.removeEventListener(FINISH_SESSION_EVENT, finish)
      window.removeEventListener(TIME_UP_EVENT, up)
    }
  }, [timer, toast])

  // Ring at the end. One timeout for the exact moment: a tab in the background runs its ticking clock late.
  useEffect(() => {
    if (!endKey) return
    if (ended) {
      if (rung.has(endKey)) return
      rung.add(endKey)
      chime()
      if (!finishOpen.current) setTimeUp(true)
      return
    }
    if (!running || !timer || !round) return
    const id = setTimeout(() => wake((n) => n + 1), round.limitMs - elapsedMs(timer) + 20)
    return () => clearTimeout(id)
  }, [endKey, ended, running]) // eslint-disable-line react-hooks/exhaustive-deps

  // After a reload the sound needs one click or key press before it can play.
  useEffect(() => {
    if (!endKey || !running) return
    window.addEventListener('pointerdown', primeSound, { once: true })
    window.addEventListener('keydown', primeSound, { once: true })
    return () => {
      window.removeEventListener('pointerdown', primeSound)
      window.removeEventListener('keydown', primeSound)
    }
  }, [endKey, running])

  // the timer may be stopped from elsewhere (the dashboard, another tab) while a message is up
  useEffect(() => {
    if (!timer) setTimeUp(false)
  }, [timer])

  return (
    <>
      {!timer ? (
        <Button onClick={() => setChoosing(true)} title="Start a study timer (Alt T starts it straight away)" icon={<Timer size={15} />} className="shrink-0 max-sm:px-3">
          <span className="sm:hidden">Timer</span>
          <span className="hidden sm:inline">Start timer</span>
        </Button>
      ) : (
        <div className={`flex h-9 shrink-0 items-center overflow-hidden rounded-full border ${running || ended ? 'border-accent-500 bg-accent-600 text-zinc-100' : 'border-zinc-700 bg-raised text-zinc-100'}`} role="timer" aria-live="off">
          <span className="flex items-center gap-2 pr-2 pl-3 text-[13px]" title={timer.label}>
            {round && left !== undefined ? <TimerRing left={left} limit={round.limitMs} running={running} size={18} /> : <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${running ? 'bg-zinc-100' : 'bg-zinc-500'}`} />}
            {resting && <span className="font-medium">Break</span>}
            <span className="num font-medium">{fmtClock(left === undefined ? ms / 1000 : Math.ceil(left / 1000))}</span>
            {!resting && <span className="hidden max-w-40 truncate lg:inline">{timer.label}</span>}
            {!running && !ended && <span className="opacity-80 max-sm:hidden">paused</span>}
          </span>
          {ended ? (
            <button type="button" onClick={() => setTimeUp(true)} className="flex h-full w-8 items-center justify-center hover:bg-black/25" aria-label={resting ? 'Break is over' : 'Time is up'} title={resting ? 'Break is over' : 'Time is up'}>
              <Bell size={13} />
            </button>
          ) : (
            <button type="button" onClick={running ? pauseTimer : resumeTimer} className="flex h-full w-8 items-center justify-center hover:bg-black/25" aria-label={running ? 'Pause timer' : 'Resume timer'} title={running ? 'Pause (Alt T)' : 'Resume (Alt T)'}>
              {running ? <Pause size={13} /> : <Play size={13} />}
            </button>
          )}
          <button type="button" onClick={() => window.dispatchEvent(new Event(FINISH_SESSION_EVENT))} className="flex h-full w-8 items-center justify-center hover:bg-black/25" aria-label={resting ? 'Stop the break' : 'Finish session'} title={resting ? 'Stop the break' : 'Finish session'}>
            <Square size={12} />
          </button>
        </div>
      )}
      <StartTimerDialog open={choosing} onClose={() => setChoosing(false)} />
      <TimeUpDialog open={timeUp && !!timer} onClose={() => setTimeUp(false)} onFinish={() => setFinishing(true)} />
      <FinishSessionDialog open={finishing} onClose={() => setFinishing(false)} />
    </>
  )
}
