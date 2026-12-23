import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { ActivityKind, Availability, PlanScope, SchedulePrefs, SubjectId } from '../../types/models'
import { setSlice, useAppData } from '../../store/store'
import { loadedBookCatalog, useBookOrder } from '../../lib/bookQuestions'
import { useSubjects } from '../../data/subjects'
import { topicLabel, unitDisplay } from '../../lib/derive'
import { bookQuestionMin, KIND_LABEL, KINDS, planningItems, workItems, type WorkItem } from '../../lib/workload'
import { fmtH, hmToMin, minToHM } from '../../lib/duration'
import { addDays, diffDays, fmtDay, fmtWeekday } from '../../lib/dates'
import { daysBetween, endFor } from '../../lib/schedule'
import { DURATION_PRESETS, itemsInScope, planningEstimate } from '../../store/planActions'
import { Field, Segmented } from '../ui/Primitives'

/* ------------------------------------------------------------------ scope */

/** Pick whole subjects, or open one to pick its topics. Shows the workload each choice adds. */
export function ScopePicker({ scope, onChange }: { scope: PlanScope; onChange: (s: PlanScope) => void }) {
  const data = useAppData()
  const subjects = useSubjects()
  const [open, setOpen] = useState<Set<SubjectId>>(new Set())
  const items = workItems(data)
  const remainingOf = (pred: (i: (typeof items)[number]) => boolean) =>
    items.filter((i) => !i.book && pred(i) && scope.kinds.includes(i.kind)).reduce((n, i) => n + planningEstimate(data, i) * (1 - (i.estimateMin ? Math.min(1, i.doneMin / i.estimateMin) : 0)), 0)

  const setSubject = (id: SubjectId, sel: 'all' | string[] | undefined) => {
    const subjects = { ...scope.subjects }
    if (sel === undefined || (Array.isArray(sel) && sel.length === 0)) delete subjects[id]
    else subjects[id] = sel
    onChange({ ...scope, subjects })
  }
  const toggleOpen = (id: SubjectId) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <div className="space-y-2">
      <ul className="divide-y divide-zinc-800 rounded-md border border-zinc-800">
        {subjects.map((s) => {
          const syl = data.syllabi[s.id]
          const sel = scope.subjects[s.id]
          const allTopics = syl?.units.flatMap((u) => u.topics.map((t) => t.id)) ?? []
          const chosen = sel === 'all' ? allTopics : sel ?? []
          const isOpen = open.has(s.id)
          const subjectMin = remainingOf((i) => i.subjectId === s.id)
          return (
            <li key={s.id}>
              <div className="flex min-h-9 items-center gap-2 px-2">
                <button type="button" onClick={() => toggleOpen(s.id)} disabled={!syl} className="flex h-6 w-6 items-center justify-center rounded-sm text-zinc-400 hover:bg-white/[0.07] disabled:opacity-30" aria-label={isOpen ? `Hide ${s.short} topics` : `Choose ${s.short} topics`} aria-expanded={isOpen}>
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <label className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px]">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-accent-500"
                    checked={sel !== undefined}
                    ref={(el) => { if (el) el.indeterminate = Array.isArray(sel) && sel.length > 0 && sel.length < allTopics.length }}
                    onChange={(e) => setSubject(s.id, e.target.checked ? 'all' : undefined)}
                  />
                  <span className="h-3.5 w-1 rounded-sm" style={{ background: s.color }} aria-hidden />
                  <span className="truncate text-zinc-100">{s.name}</span>
                  {Array.isArray(sel) && <span className="shrink-0 text-[12px] text-zinc-500">{sel.length} of {allTopics.length} topics</span>}
                </label>
                <span className="num shrink-0 text-[12px] text-zinc-500">{syl || subjectMin ? fmtH(subjectMin) : 'no syllabus'}</span>
              </div>
              {isOpen && syl && (
                <div className="max-h-72 overflow-y-auto border-t border-zinc-800 bg-zinc-950/50 py-1">
                  {syl.units.map((u) => {
                    const ids = u.topics.map((t) => t.id)
                    const allIn = ids.length > 0 && ids.every((id) => chosen.includes(id))
                    const someIn = ids.some((id) => chosen.includes(id))
                    const setUnit = (on: boolean) => {
                      const next = on ? [...new Set([...chosen, ...ids])] : chosen.filter((id) => !ids.includes(id))
                      setSubject(s.id, next.length === allTopics.length ? 'all' : next)
                    }
                    return (
                      <div key={u.id}>
                        <label className="flex h-7 items-center gap-2 pl-9 text-[12.5px] font-medium text-zinc-300">
                          <input type="checkbox" className="h-3.5 w-3.5 accent-accent-500" checked={allIn} ref={(el) => { if (el) el.indeterminate = someIn && !allIn }} onChange={(e) => setUnit(e.target.checked)} />
                          {unitDisplay(u)}
                        </label>
                        {u.topics.map((t) => (
                          <label key={t.id} className="flex h-6 items-center gap-2 pl-14 text-[12.5px] text-zinc-400 hover:text-zinc-200">
                            <input
                              type="checkbox"
                              className="h-3 w-3 accent-accent-500"
                              checked={chosen.includes(t.id)}
                              onChange={(e) => {
                                const next = e.target.checked ? [...chosen, t.id] : chosen.filter((x) => x !== t.id)
                                setSubject(s.id, next.length === allTopics.length ? 'all' : next)
                              }}
                            />
                            <span className="truncate">{topicLabel(t)}</span>
                            <span className="num ml-auto pr-3 text-[12px] text-zinc-600">{fmtH(remainingOf((i) => i.topicId === t.id))}</span>
                          </label>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <legend className="sr-only">Activities to include</legend>
        <span className="text-[12.5px] text-zinc-500">Include</span>
        {KINDS.map((k) => (
          <label key={k} className="flex items-center gap-1.5 text-[13px] text-zinc-300">
            <input type="checkbox" className="h-3.5 w-3.5 accent-accent-500" checked={scope.kinds.includes(k)} onChange={(e) => onChange({ ...scope, kinds: e.target.checked ? [...scope.kinds, k] : scope.kinds.filter((x) => x !== k) })} />
            {KIND_LABEL[k]}
          </label>
        ))}
      </fieldset>
      <BookPicker scope={scope} onChange={onChange} />
    </div>
  )
}

const left = (data: ReturnType<typeof useAppData>, i: WorkItem) => planningEstimate(data, i) * (1 - (i.estimateMin ? Math.min(1, i.doneMin / i.estimateMin) : 0))

/** Questions from your books: per book, none, its syllabus sections or the whole book. One task per book section. */
function BookPicker({ scope, onChange }: { scope: PlanScope; onChange: (s: PlanScope) => void }) {
  const data = useAppData()
  const subjects = useSubjects()
  const hasBook = data.questions.some((q) => q.type === 'book')
  const order = useBookOrder(hasBook)
  if (!hasBook) return null
  const items = planningItems(data).filter((i) => i.book)
  const books = new Map<string, { title: string; subjectId: SubjectId; syl: WorkItem[]; all: WorkItem[] }>()
  for (const i of items) {
    const b = i.book!
    const e = books.get(b.bookId) ?? { title: i.title.split(' · ')[0], subjectId: i.subjectId, syl: [], all: [] }
    e.all.push(i)
    if (b.inSyllabus) e.syl.push(i)
    books.set(b.bookId, e)
  }
  // Books in the order they were received (the catalogue's), not the order their first section is planned.
  const position = new Map((loadedBookCatalog()?.subjects ?? []).flatMap((s) => s.books.map((b) => `${s.subjectId}-${b.key}`)).map((id, i) => [id, i]))
  const sorted = [...books.entries()].sort((a, b) => (position.get(a[0]) ?? 0) - (position.get(b[0]) ?? 0))
  const perQ = bookQuestionMin(data)
  const setBook = (id: string, v: 'none' | 'syllabus' | 'all') => {
    const next = { ...(scope.books ?? {}) }
    if (v === 'none') delete next[id]
    else next[id] = v
    onChange({ ...scope, books: Object.keys(next).length ? next : undefined })
  }
  const sum = (l: WorkItem[]) => l.reduce((n, i) => n + left(data, i), 0)
  const count = (l: WorkItem[]) => l.reduce((n, i) => n + (i.book?.questionIds.length ?? 0), 0)
  return (
    <fieldset className="rounded-md border border-zinc-800 px-3 py-2.5">
      <legend className="px-1 text-[12.5px] font-medium text-zinc-300">Questions from your books</legend>
      <p className="mb-2 text-[12px] text-zinc-500">
        Each book section's questions become one task, in the book's reading order, after the topics of their unit. Done questions count as done.
      </p>
      <label className="mb-2 flex flex-wrap items-center gap-2 text-[12.5px] text-zinc-400">
        Each question counts as
        <input
          type="number"
          min={1}
          max={180}
          className="h-7 w-16 rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[13px] text-zinc-100"
          value={perQ}
          onChange={(e) => {
            const v = Math.round(Number(e.target.value))
            if (v >= 1 && v <= 180) setSlice('prefs', (p) => ({ ...p, bookQuestionMin: v }))
          }}
          aria-label="Minutes per book question"
        />
        minutes (your estimate; change it any time)
      </label>
      {!order ? (
        <p className="text-[12.5px] text-zinc-500">Loading your books…</p>
      ) : (
        <ul className="space-y-1.5">
          {subjects
            .filter((s) => [...books.values()].some((b) => b.subjectId === s.id))
            .flatMap((s) =>
              sorted
                .filter(([, b]) => b.subjectId === s.id)
                .map(([id, b]) => (
                  <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="h-3.5 w-1 rounded-sm" style={{ background: s.color }} aria-hidden />
                    <span className="min-w-[9rem] text-[13px] text-zinc-200">
                      {b.title} <span className="text-zinc-500">{s.short}</span>
                    </span>
                    <Segmented
                      label={`${b.title}: questions to schedule`}
                      value={scope.books?.[id] ?? 'none'}
                      onChange={(v) => setBook(id, v)}
                      options={[
                        { value: 'none', label: 'None' },
                        { value: 'syllabus', label: `Syllabus · ${count(b.syl)} · ${fmtH(sum(b.syl))}` },
                        { value: 'all', label: `Whole book · ${count(b.all)} · ${fmtH(sum(b.all))}` },
                      ]}
                    />
                  </li>
                )),
            )}
        </ul>
      )}
    </fieldset>
  )
}

/** Totals of the selected scope, for the form header. */
export function useScopeTotals(scope: PlanScope): { items: number; remainingMin: number; byKind: Record<ActivityKind, number> } {
  const data = useAppData()
  return useMemo(() => {
    const items = itemsInScope(data, scope)
    const byKind = { reading: 0, lecture: 0, practice: 0, revision: 0, custom: 0 } as Record<ActivityKind, number>
    let remainingMin = 0
    for (const i of items) {
      const m = planningEstimate(data, i) * (1 - (i.estimateMin ? Math.min(1, i.doneMin / i.estimateMin) : 0))
      byKind[i.kind] += m
      remainingMin += m
    }
    return { items: items.length, remainingMin, byKind }
  }, [data, scope])
}

/* --------------------------------------------------------------- duration */

/** Start date, then 7 / 15 / 30 / 45 days, a custom number of days, or a target date. Counting is inclusive. */
export function DurationPicker({ start, days, onChange }: { start: string; days: number; onChange: (start: string, days: number) => void }) {
  // A new plan starts with neither a start date nor a duration (start '' and days 0) until the user picks them.
  const preset = (DURATION_PRESETS as readonly number[]).includes(days) ? days : 0
  const [custom, setCustom] = useState(preset || !days ? '' : String(days))
  const end = start && days > 0 ? endFor(start, days) : ''
  useEffect(() => {
    if (days > 0 && !(DURATION_PRESETS as readonly number[]).includes(days)) setCustom(String(days))
  }, [days])
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field label="Start date" htmlFor="plan-start">
          <input id="plan-start" type="date" className="field" value={start} onChange={(e) => e.target.value && onChange(e.target.value, days)} />
        </Field>
        <div>
          <span className="label">Duration</span>
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Duration">
            {DURATION_PRESETS.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={days === n} onClick={() => onChange(start, n)}
                className={`h-8 rounded-md border px-2.5 text-[13px] ${days === n ? 'border-accent-600 bg-accent-600/15 text-zinc-50' : 'border-zinc-700 text-zinc-300 hover:border-zinc-600'}`}>
                {n} days
              </button>
            ))}
            <label className={`flex h-8 items-center gap-1.5 rounded-md border px-2 text-[13px] ${!preset && days > 0 ? 'border-accent-600 bg-accent-600/15' : 'border-zinc-700'}`}>
              <span className="text-zinc-300">Custom</span>
              <input
                className="num w-16 rounded-sm border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[13px] text-zinc-100 focus:border-accent-600 focus:outline-none"
                inputMode="numeric"
                aria-label="Custom number of days"
                value={custom}
                placeholder="days"
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d]/g, '')
                  setCustom(v)
                  const n = Number(v)
                  if (n > 0 && n <= 3650) onChange(start, n)
                }}
              />
            </label>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Or finish by" htmlFor="plan-end">
          <input id="plan-end" type="date" className="field" min={start || undefined} disabled={!start} value={end} onChange={(e) => e.target.value && start && e.target.value >= start && onChange(start, daysBetween(start, e.target.value))} />
        </Field>
        <p className="pb-1.5 text-[12.5px] text-zinc-400" aria-live="polite">
          {end ? (
            <>{fmtWeekday(start)} {fmtDay(start)} to {fmtWeekday(end)} {fmtDay(end)}: <span className="num text-zinc-100">{days}</span> days, both ends included.</>
          ) : !start ? 'Choose the day you want to start.' : 'Choose how long the plan runs, or the date to finish by.'}
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ availability */

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function HMInput({ value, onChange, label, allowEmpty, placeholder }: { value: number | undefined; onChange: (v: number | undefined) => void; label: string; allowEmpty?: boolean; placeholder?: string }) {
  const [t, setT] = useState(value === undefined ? '' : minToHM(value))
  useEffect(() => setT(value === undefined ? '' : minToHM(value)), [value])
  return (
    <input
      className="field num px-1.5 text-center"
      aria-label={label}
      value={t}
      placeholder={placeholder ?? (allowEmpty ? 'none' : '0:00')}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => {
        if (allowEmpty && !t.trim()) return onChange(undefined)
        const m = hmToMin(t)
        if (m === undefined || m > 24 * 60) setT(value === undefined ? '' : minToHM(value))
        else onChange(m)
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

/** Hours per weekday (0 = rest day), daily maximum, session length, buffer days and preferred times. */
export function AvailabilityFields({ value, onChange, entered, onEnter }: {
  value: Availability
  onChange: (a: Availability) => void
  /** For a new plan: the weekdays the user has filled in (undefined = not yet), shown blank until then. */
  entered?: (number | undefined)[]
  onEnter?: (day: number, min: number | undefined) => void
}) {
  const set = (p: Partial<Availability>) => onChange({ ...value, ...p })
  const perWeek = value.weekdayMin.reduce((n, m) => n + Math.min(m, value.maxDailyMin ?? Infinity), 0)
  const [holiday, setHoliday] = useState('')
  const holidays = Object.entries(value.dateMin ?? {}).filter(([, m]) => m === 0).map(([d]) => d).sort()
  const setHolidays = (list: string[]) => {
    const rest = Object.fromEntries(Object.entries(value.dateMin ?? {}).filter(([, m]) => m !== 0))
    const dateMin = { ...rest, ...Object.fromEntries(list.map((d) => [d, 0])) }
    set({ dateMin: Object.keys(dateMin).length ? dateMin : undefined })
  }
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <span className="label mb-0">Study time each weekday (h:mm, 0 for a rest day)</span>
          <span className="num text-[12px] text-zinc-500">{entered && entered.some((m) => m === undefined) ? `${entered.filter((m) => m !== undefined).length} of 7 days filled in` : `${fmtH(perWeek)} a week`}</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {WEEK_ORDER.map((d) => (
            <label key={d} className="block">
              <span className={`mb-0.5 block text-center text-[12px] ${value.weekdayMin[d] > 0 ? 'text-zinc-400' : 'text-zinc-600'}`}>{DOW[d]}</span>
              {entered ? (
                <HMInput label={`${DOW[d]} study time`} value={entered[d]} allowEmpty placeholder="h:mm" onChange={(m) => onEnter?.(d, m)} />
              ) : (
                <HMInput label={`${DOW[d]} study time`} value={value.weekdayMin[d]} onChange={(m) => set({ weekdayMin: value.weekdayMin.map((x, i) => (i === d ? m ?? 0 : x)) })} />
              )}
            </label>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Daily maximum">
          <HMInput label="Daily maximum" value={value.maxDailyMin} allowEmpty onChange={(m) => set({ maxDailyMin: m || undefined })} />
        </Field>
        <Field label="Session length">
          <select className="field h-8 py-0" value={value.sessionMin} onChange={(e) => set({ sessionMin: Number(e.target.value) })}>
            {[25, 30, 45, 60, 75, 90, 120].map((m) => <option key={m} value={m}>{fmtH(m)}</option>)}
          </select>
        </Field>
        <Field label="Buffer days">
          <input className="field num" inputMode="numeric" value={value.bufferDays} onChange={(e) => set({ bufferDays: Math.min(60, Number(e.target.value.replace(/[^\d]/g, '') || 0)) })} aria-describedby="buffer-hint" />
        </Field>
        <Field label="Preferred times (optional)">
          <input className="field" placeholder="6-8 am, 9-11 pm" value={value.slots ?? ''} onChange={(e) => set({ slots: e.target.value || undefined })} />
        </Field>
      </div>
      <p id="buffer-hint" className="hint">Buffer days are the last study days before the deadline, kept free for slippage.</p>
      <div>
        <span className="label">Holidays (optional)</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <input type="date" className="field h-8 w-auto py-0" aria-label="Holiday date" value={holiday} onChange={(e) => setHoliday(e.target.value)} />
          <button type="button" className="h-8 rounded-md border border-zinc-700 px-2.5 text-[13px] text-zinc-300 hover:border-zinc-600 disabled:opacity-50" disabled={!holiday || holidays.includes(holiday)}
            onClick={() => { setHolidays([...holidays, holiday]); setHoliday('') }}>
            Add holiday
          </button>
          {holidays.map((d) => (
            <span key={d} className="flex h-7 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 pl-2 pr-1 text-[12.5px] text-zinc-200">
              {fmtWeekday(d)} {fmtDay(d)}
              <button type="button" className="rounded px-1 text-zinc-500 hover:text-zinc-100" aria-label={`Remove holiday ${fmtDay(d)}`} onClick={() => setHolidays(holidays.filter((x) => x !== d))}>×</button>
            </span>
          ))}
        </div>
        <p className="hint mt-1">Nothing is scheduled on a holiday. For a weekly rest day, set that weekday to 0:00.</p>
      </div>
    </div>
  )
}

/** Raises every study weekday by the same number of minutes (for "add time a day" suggestions). */
export function addPerDay(a: Availability, extra: number): Availability {
  return { ...a, weekdayMin: a.weekdayMin.map((m) => (m > 0 ? m + extra : m)), maxDailyMin: a.maxDailyMin ? a.maxDailyMin + extra : undefined }
}

/* ------------------------------------------------------------ preferences */

/** Optional scheduling controls. The defaults work without opening this. */
export function PrefsFields({ value, onChange, subjects }: { value: SchedulePrefs; onChange: (p: SchedulePrefs) => void; subjects: SubjectId[] }) {
  const all = useSubjects()
  const set = (p: Partial<SchedulePrefs>) => onChange({ ...value, ...p })
  const [intervals, setIntervals] = useState(value.revision.intervals.join(', '))
  useEffect(() => setIntervals(value.revision.intervals.join(', ')), [value.revision.intervals])
  return (
    <div className="space-y-3">
      <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-[13px] text-zinc-300"><input type="checkbox" className="accent-accent-500" checked={value.alternateSubjects} onChange={(e) => set({ alternateSubjects: e.target.checked })} /> Alternate subjects</label>
        <label className="flex items-center gap-2 text-[13px] text-zinc-300"><input type="checkbox" className="accent-accent-500" checked={value.respectDependencies} onChange={(e) => set({ respectDependencies: e.target.checked })} /> Study prerequisites first</label>
        <label className="flex items-center gap-2 text-[13px] text-zinc-300"><input type="checkbox" className="accent-accent-500" checked={value.priorityFirst} onChange={(e) => set({ priorityFirst: e.target.checked })} /> High-priority work first</label>
        <label className="flex items-center gap-2 text-[13px] text-zinc-300">
          Difficulty
          <select className="field h-7 w-auto py-0 text-[12.5px]" value={value.difficultyOrder} onChange={(e) => set({ difficultyOrder: e.target.value as SchedulePrefs['difficultyOrder'] })}>
            <option value="none">Syllabus order</option>
            <option value="hard-first">Hardest first</option>
            <option value="easy-first">Easiest first</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-zinc-300">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent-500" checked={value.revision.enabled} onChange={(e) => set({ revision: { ...value.revision, enabled: e.target.checked } })} /> Revise each topic after</label>
        <input className="field num h-7 w-28 text-[12.5px]" aria-label="Revision intervals in days" disabled={!value.revision.enabled} value={intervals} onChange={(e) => setIntervals(e.target.value)}
          onBlur={() => {
            const list = [...new Set(intervals.split(/[,\s]+/).map(Number).filter((n) => n > 0 && n < 400))].sort((a, b) => a - b)
            set({ revision: { ...value.revision, intervals: list.length ? list : [1, 7] } })
          }} />
        <span>days, each</span>
        <input className="field num h-7 w-14 text-[12.5px]" aria-label="Revision size in percent" disabled={!value.revision.enabled} value={value.revision.sharePct} inputMode="numeric"
          onChange={(e) => set({ revision: { ...value.revision, sharePct: Math.min(100, Number(e.target.value.replace(/[^\d]/g, '') || 0)) } })} />
        <span>% of the topic's time</span>
      </div>
      {value.alternateSubjects && subjects.length > 1 && (
        <div>
          <div className="label">Subject share of time (relative)</div>
          <div className="flex flex-wrap gap-2">
            {subjects.map((id) => (
              <label key={id} className="flex items-center gap-1.5 text-[12.5px] text-zinc-300">
                {all.find((s) => s.id === id)?.short ?? id}
                <input className="field num h-7 w-14 text-[12.5px]" inputMode="decimal" value={value.subjectWeights?.[id] ?? 1}
                  onChange={(e) => set({ subjectWeights: { ...(value.subjectWeights ?? {}), [id]: Math.max(0.1, Number(e.target.value) || 1) } })} />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Days from today, for copy like "in 12 days". */
export function daysFromToday(d: string, today: string): number {
  return diffDays(d, today)
}

export { addDays }
