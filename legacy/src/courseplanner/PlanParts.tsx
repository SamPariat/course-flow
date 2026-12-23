import { useEffect, useState, type ReactNode } from 'react'
import { fmtDay } from '../lib/dates'
import { courseName } from '../lib/planWords'

const btn = 'inline-flex min-h-9 items-center justify-center rounded-lg border border-transparent bg-[#26201d] px-3 text-[13px] font-medium text-zinc-100 shadow-[inset_0_1px_0_rgb(255_232_206/0.12),0_0_0_1px_rgb(0_0_0/0.4)] hover:bg-[#302825] max-sm:min-h-11'
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/** The planner's tabs, and the choices inside one tab. The one you are on is marked by a line, not a filled pill. */
export function Tabs({ label, items, value, onChange, small }: { label: string; items: { id: string; label: string }[]; value: string; onChange: (id: string) => void; small?: boolean }) {
  return (
    <nav aria-label={label} className={`flex max-w-full gap-5 overflow-x-auto ${small ? '' : 'mb-5 border-b border-zinc-800'}`}>
      {items.map((t) => (
        <button key={t.id} type="button" aria-current={value === t.id ? 'page' : undefined} onClick={() => onChange(t.id)}
          className={`-mb-px shrink-0 border-b-2 pb-2 max-sm:min-h-11 ${small ? 'text-[13.5px]' : 'text-[15px]'} ${value === t.id ? 'border-zinc-100 font-medium text-zinc-50' : 'border-transparent text-zinc-400 hover:text-zinc-100'}`}>
          {t.label}
        </button>
      ))}
    </nav>
  )
}

export interface Missed { name: string; date: string; lateDays: number; passed: boolean }
const lateText = (x: Missed) => (x.passed ? `The ${courseName(x.name)} exam has passed with lectures left.` : `${courseName(x.name)} finishes ${days(x.lateDays)} after its exam on ${fmtDay(x.date)}.`)

/** Everything that needs a decision, said once: days that were missed, and courses planned to end after their exam. */
export function DayNotice({ missedDays, missedTime, late, fix, onTomorrow, onReplan, onExamOrder, onExams, onLater }: {
  missedDays: number
  missedTime: string
  late: Missed[]
  fix: 'all' | 'some' | null
  onTomorrow: () => void
  onReplan: () => void
  onExamOrder: () => void
  onExams: () => void
  onLater: () => void
}) {
  if (!missedDays && !late.length) return null
  return (
    <section aria-label="Needs a decision" className="space-y-3 rounded-xl border border-warn/60 bg-warn/10 px-4 py-3.5 sm:px-5">
      {missedDays > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
          <p className="min-w-0 flex-1 basis-64 text-[14px] text-zinc-100">{days(missedDays)} missed, {missedTime} of lectures.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={onTomorrow} title="Keep today as it is and start the remaining lectures again tomorrow">Push to tomorrow</button>
            <button type="button" className={btn} onClick={onReplan}>Review and replan</button>
            <button type="button" className="min-h-9 px-2 text-[13px] text-zinc-300 underline decoration-zinc-600 underline-offset-4 hover:text-zinc-50 max-sm:min-h-11" onClick={onLater}>Not now</button>
          </div>
        </div>
      )}
      {late.length > 0 && (
        <div className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 ${missedDays ? 'border-t border-warn/25 pt-3' : ''}`}>
          <div className="min-w-0 flex-1 basis-64 text-[14px] text-zinc-100">
            {late.map((x) => <p key={x.name}>{lateText(x)}</p>)}
            {fix && <p className="text-[13px] text-zinc-300">{fix === 'all' ? 'Studying the earliest exam first meets every exam, at the same hours a day.' : 'Studying the earliest exam first meets more of them. You will still need more hours a day.'}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {fix && <button type="button" className={btn} onClick={onExamOrder}>Study earliest exam first</button>}
            <button type="button" className={btn} onClick={onExams}>Exam dates and hours</button>
          </div>
        </div>
      )}
    </section>
  )
}

/** Hours a day, tried on the plan before anything is saved. */
export function HoursTry({ hours, preview, onUse }: { hours: number; preview: (h: number) => { finish: string; missed: Missed[] }; onUse: (h: number) => void }) {
  const [draft, setDraft] = useState(hours)
  const [seen, setSeen] = useState<{ h: number; finish: string; missed: Missed[] } | null>(null)
  useEffect(() => setDraft(hours), [hours])
  // Working a plan out takes a moment, so it waits until the slider rests.
  useEffect(() => {
    const t = setTimeout(() => setSeen({ h: draft, ...preview(draft) }), 120)
    return () => clearTimeout(t)
  }, [draft, preview])
  const set = (v: number) => setDraft(Math.max(0, Math.min(16, Math.round((v || 0) * 4) / 4)))
  const changed = Math.abs(draft - hours) > 0.01
  const now = seen?.h === draft ? seen : null
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="text-[14px] text-zinc-100" htmlFor="hours-try">Hours a day</label>
        <input id="hours-try" aria-label="Engineering hours per day slider" type="range" min={0} max={16} step={0.25} value={draft} onChange={(e) => set(parseFloat(e.target.value))} className="h-9 min-w-40 flex-1 cursor-pointer accent-[#e4ded5]" />
        <input aria-label="Engineering hours per day" type="number" min={0} max={16} step={0.25} value={draft} onChange={(e) => set(parseFloat(e.target.value))} className="w-20 rounded-lg border bg-[#090707] px-2 py-1.5 text-right text-[14px] text-zinc-100 tabular-nums" />
      </div>
      <div aria-live="polite" className="min-h-11 text-[13.5px]">
        {!now ? <p className="text-zinc-400">Working it out…</p> : draft <= 0 ? <p className="text-zinc-400">No study days at 0 hours.</p> : (
          <>
            <p className="text-zinc-200">{now.finish ? `Everything finished by ${fmtDay(now.finish)}.` : 'Nothing left to plan.'}</p>
            {now.missed.length ? now.missed.map((x) => <p key={x.name} className="text-warn">{lateText(x)}</p>) : <p className="text-ok">No exam is missed.</p>}
          </>
        )}
      </div>
      {changed && (
        <div className="flex gap-2">
          <button type="button" onClick={() => onUse(draft)} className="min-h-9 rounded-lg bg-accent-600 px-3.5 text-[13px] font-medium text-white hover:bg-accent-700 max-sm:min-h-11">Use this plan</button>
          <button type="button" onClick={() => setDraft(hours)} className={btn}>Keep {hours} hours</button>
        </div>
      )}
    </div>
  )
}

/** One planned course in Setup: a line that opens. */
export function CourseLine({ on, name, facts, warn, onToggle, children }: { on: boolean; name: string; facts: ReactNode; warn?: ReactNode; onToggle: (on: boolean) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="border-b border-zinc-800/80 last:border-0">
      <div className="flex items-center gap-3 py-2.5">
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} aria-label={`Include ${name}`} className="h-4 w-4 shrink-0 cursor-pointer" />
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-left">
          <span className="min-w-0 flex-1">
            <span className={`block text-[14px] ${on ? 'text-zinc-50' : 'text-zinc-300'}`}>{name}</span>
            <span className="block text-[12.5px] text-zinc-400 tabular-nums">{facts}</span>
          </span>
          <span className="shrink-0 text-[12.5px] text-zinc-400 underline decoration-zinc-700 underline-offset-4">{open ? 'Close' : 'Change'}</span>
        </button>
      </div>
      {warn}
      {open && <div className="pb-4 sm:pl-7">{children}</div>}
    </li>
  )
}
