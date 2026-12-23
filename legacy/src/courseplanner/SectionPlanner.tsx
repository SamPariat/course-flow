import { useMemo, useState } from 'react'
import { useSlice } from '../store/store'
import { onBreak, startTimer } from '../store/timer'
import {
  BASIS_LABEL,
  DEPTHS,
  DEPTH_INFO,
  courseBasis,
  isSectionDone,
  PACE_SAMPLES,
  scheduleSections,
  sectionKey,
  sectionPace,
  sectionTask,
  sectionTime,
  type Basis,
  type CourseDef,
  type Depth,
  type Mix,
  type SectionDef,
  type SectionPrefs,
  type SeScope,
} from './sections'

interface Props {
  inputs: { courses: CourseDef[]; capacity: (iso: string) => number; today: string }
  prefs: SectionPrefs
  onChange: (next: SectionPrefs) => void
  /** Ticks or unticks a section's lectures in the completion record the whole planner reads. */
  onSetDone: (courseId: string, spans: [number, number][], done: boolean) => void
  /** The syllabus subject a course belongs to, so timed study counts towards it. */
  subjectOf: (courseId: string) => string | undefined
  fmtHM: (hours: number) => string
  fmtDay: (iso: string) => string
  todayISO: string
}

const MIX_LABEL: Record<Mix, string> = {
  together: 'All courses each day',
  sequential: 'One course after another',
  exam_first: 'Earliest exam first',
}

/** "1 page", "3 pages"; nothing for zero. */
const plural = (n: number | undefined, word: string) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '')

const KIND_LABEL = { whole: '', start: 'starts', continue: 'continues', finish: 'finishes' } as const

const card = 'card p-4 sm:p-5'
const field = 'bg-[#090707] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 tabular-nums'

export default function SectionPlanner({ inputs, prefs, onChange, onSetDone, subjectOf, fmtHM, fmtDay, todayISO }: Props) {
  const sessions = useSlice('sessions')
  const timer = useSlice('timer')
  const { courses } = inputs
  const [showDone, setShowDone] = useState(false)
  const [dayLimit, setDayLimit] = useState(14)
  const [view, setView] = useState<'course' | 'days'>('course')
  const [justTicked, setJustTicked] = useState<ReadonlySet<string>>(new Set())

  const plan = useMemo(
    () => scheduleSections({ courses, prefs, capacity: inputs.capacity, today: inputs.today }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [courses, prefs, inputs.today, inputs.capacity],
  )

  // Open the course with work today; after that the reader decides, so nothing folds away under a tick.
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const id = plan.days[0]?.items[0]?.courseId ?? plan.courses.find((c) => c.remainingSections > 0)?.courseId ?? courses[0]?.id
    return id ? { [id]: true } : {}
  })

  const set = (patch: Partial<SectionPrefs>) => onChange({ ...prefs, ...patch })
  const setSetting = (patch: Partial<SectionPrefs['settings']>) => onChange({ ...prefs, settings: { ...prefs.settings, ...patch } })
  const setDepth = (key: string, d: Depth) => set({ depth: { ...prefs.depth, [key]: d } })
  const setAllDepth = (course: CourseDef, d: Depth) => {
    const next = { ...prefs.depth }
    course.sections.forEach((s) => { next[sectionKey(course.id, s.id)] = d })
    set({ depth: next })
  }
  const setHours = (key: string, raw: string) => {
    const next = { ...prefs.hours }
    const v = parseFloat(raw)
    if (!raw.trim() || !Number.isFinite(v) || v <= 0) delete next[key]
    else next[key] = Math.min(200, v)
    set({ hours: next })
  }
  const setDone = (courseId: string, sec: SectionDef, v: boolean) => {
    setJustTicked((prev) => {
      const next = new Set(prev)
      if (v) next.add(sectionKey(courseId, sec.id))
      else next.delete(sectionKey(courseId, sec.id))
      return next
    })
    if (sec.spans?.length) onSetDone(courseId, sec.spans, v)
    else {
      const key = sectionKey(courseId, sec.id)
      set({ done: { ...prefs.done, [key]: v }, doneOn: { ...prefs.doneOn, [key]: v ? inputs.today : '' } })
    }
  }

  const usesBook = prefs.settings.basis !== 'lectures'
  const hasSe = courses.some((c) => c.id === 'se_nptel')
  const byId = new Map(courses.map((c) => [c.id, c]))
  const sectionOf = (courseId: string, sectionId: string) => byId.get(courseId)?.sections.find((s) => s.id === sectionId)
  const days = plan.days.slice(0, dayLimit)
  const remainingSections = plan.courses.reduce((a, c) => a + c.remainingSections, 0)

  if (!courses.length) {
    return (
      <section className={card} data-testid="sections-empty">
        <h2 className="section-title">Sections</h2>
        <p className="text-xs text-slate-400 mt-1">Turn on at least one course in Setup to plan it section by section.</p>
      </section>
    )
  }

  return (
    <div className="space-y-4" data-testid="sections-tab">
      <section className={`${card} space-y-3`}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="section-title">Study by section</h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-xl">
              Each course is split into its own sections. A section&rsquo;s time comes from its primary book pages (or lecture video, if you choose), scaled by the depth you pick.
              Long or deep sections take several days; short ones share a day. Your daily hours come from Setup.
            </p>
          </div>
          <div className="text-right tabular-nums max-sm:text-left" data-testid="sections-summary">
            <div className="text-lg font-bold text-slate-100">{fmtHM(plan.totalHours)}</div>
            <div className="text-xs text-slate-400">
              {remainingSections} sections left{plan.finish ? ` · done ${fmtDay(plan.finish)}` : plan.truncated ? ' · no end in sight: add daily hours' : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-xs text-slate-300">
          <label className="flex flex-col gap-1">
            Start from (empty: today)
            <input
              type="date"
              className={field}
              value={prefs.settings.startDate}
              min={todayISO}
              onChange={(e) => setSetting({ startDate: e.target.value })}
              aria-label="Start date for the section plan"
            />
          </label>
          <label className="flex flex-col gap-1">
            Order
            <select
              className={field}
              value={prefs.settings.mix}
              onChange={(e) => setSetting({ mix: e.target.value as Mix })}
              aria-label="How courses share the days"
            >
              {(Object.keys(MIX_LABEL) as Mix[]).map((m) => (
                <option key={m} value={m}>{MIX_LABEL[m]}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Time from
            <select
              className={field}
              value={prefs.settings.basis}
              onChange={(e) => setSetting({ basis: e.target.value as Basis })}
              aria-label="What a section's time comes from"
            >
              {(Object.keys(BASIS_LABEL) as Basis[]).map((b) => (
                <option key={b} value={b}>{BASIS_LABEL[b]}</option>
              ))}
            </select>
          </label>
          <label className={`flex flex-col gap-1 ${usesBook ? '' : 'opacity-40'}`}>
            Minutes per page
            <input
              type="number"
              min={0.5}
              max={20}
              step={0.5}
              className={`${field} w-20`}
              value={prefs.settings.minPerPage}
              disabled={!usesBook}
              onChange={(e) => setSetting({ minPerPage: Math.max(0.5, Math.min(20, parseFloat(e.target.value) || 3)) })}
              aria-label="Minutes per book page"
            />
          </label>
          <label className={`flex flex-col gap-1 ${usesBook ? '' : 'opacity-40'}`}>
            Extra for exercises (%)
            <input
              type="number"
              min={0}
              max={300}
              step={5}
              className={`${field} w-20`}
              value={prefs.settings.exercisePct}
              disabled={!usesBook}
              onChange={(e) => setSetting({ exercisePct: Math.max(0, Math.min(300, parseFloat(e.target.value) || 0)) })}
              aria-label="Extra time for examples and problems, percent of reading time"
            />
          </label>
          {hasSe && (
            <label className={`flex flex-col gap-1 ${prefs.settings.basis === 'book' ? '' : 'opacity-40'}`}>
              Software Engineering
              <select
                className={field}
                value={prefs.settings.basis === 'book' ? prefs.settings.seScope : 'syllabus'}
                disabled={prefs.settings.basis !== 'book'}
                onChange={(e) => setSetting({ seScope: e.target.value as SeScope })}
                aria-label="Software Engineering coverage"
              >
                <option value="syllabus">Syllabus only</option>
                <option value="book">Whole book</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-2 pb-1 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-emerald-400" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
            Show finished sections
          </label>
        </div>

        <div className="flex flex-wrap gap-2 text-xs text-slate-400">
          {DEPTHS.map((d) => (
            <span key={d} className="rounded-md border border-slate-800 px-2 py-1">
              <strong className="text-slate-200">{DEPTH_INFO[d].label} ×{DEPTH_INFO[d].mult}</strong> {DEPTH_INFO[d].hint}
            </span>
          ))}
        </div>
      </section>

      <div className="flex gap-1 w-fit rounded-xl border border-slate-800 bg-[#110f0d] p-1">
        {([['course', 'By course'], ['days', 'Day by day']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${view === id ? 'bg-accent-600 text-white' : 'text-slate-400 hover:text-slate-100'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'course' && courses.map((course) => {
        const summary = plan.courses.find((c) => c.courseId === course.id)
        const basis = courseBasis(course, prefs)
        const isOpen = !!open[course.id]
        const all = course.sections
          .map((sec) => {
            const key = sectionKey(course.id, sec.id)
            return { sec, key, done: isSectionDone(sec, key, prefs), time: sectionTime(sec, key, prefs, basis), span: plan.spans[key] }
          })
        const rows = all.filter((r) => showDone || !r.done || justTicked.has(r.key))
        const hidden = all.length - rows.length
        return (
          <section key={course.id} className={`${card} space-y-3`} data-testid={`sections-course-${course.id}`}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-100">
                  <button
                    type="button"
                    data-course-toggle
                    aria-expanded={isOpen}
                    onClick={() => setOpen((o) => ({ ...o, [course.id]: !o[course.id] }))}
                    className="flex max-w-full items-center gap-2 text-left"
                  >
                    <span className="inline-block w-[3px] h-4 rounded-sm shrink-0" style={{ background: course.color }} aria-hidden />
                    <span className="truncate">{course.name}</span>
                    <span aria-hidden className="text-slate-400">{isOpen ? '▾' : '▸'}</span>
                  </button>
                </h3>
                <p className="text-xs text-slate-400 tabular-nums">
                  {summary?.remainingSections ?? 0} of {course.sections.length} sections left · {fmtHM(summary?.remainingHours ?? 0)}
                  {summary?.finish ? ` · finishes ${fmtDay(summary.finish)}` : ''}
                  {summary?.lateDays != null && course.examDate
                    ? summary.lateDays > 0
                      ? ` · ${summary.lateDays} days after the exam`
                      : ` · ${-summary.lateDays} days before the exam`
                    : ''}
                </p>
                {course.id === 'se_nptel' && basis !== 'lectures' && (
                  <p className="text-xs text-slate-400">Page numbers are PDF pages of your Pressman file, which run 29 ahead of the printed page numbers.</p>
                )}
                {basis !== prefs.settings.basis && (
                  <p className="text-xs text-slate-400">No book pages for this course, so its time comes from the lectures.</p>
                )}
                {!!summary?.unplannedSections && (
                  <p className="text-xs text-amber-300" data-testid={`sections-unplanned-${course.id}`}>
                    {summary.unplannedSections} {summary.unplannedSections === 1 ? 'section has' : 'sections have'} no {basis === 'book' ? 'book pages' : basis === 'lectures' ? 'lectures' : 'pages or lectures'} and {summary.unplannedSections === 1 ? 'is' : 'are'} not scheduled. Type hours to include {summary.unplannedSections === 1 ? 'it' : 'them'}.
                  </p>
                )}
              </div>
              {isOpen && <div className="flex items-center gap-1 text-xs text-slate-400">
                Set all:
                {DEPTHS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setAllDepth(course, d)}
                    className="px-2 py-1 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800"
                  >
                    {DEPTH_INFO[d].label}
                  </button>
                ))}
              </div>}
            </div>

            {isOpen && <PaceNote course={course} prefs={prefs} sessions={sessions} onPace={(pace) => onChange({ ...prefs, pace })} />}

            {!isOpen ? null : rows.length === 0 ? (
              <p className="text-xs text-slate-400">Every section here is finished.</p>
            ) : (
              <ul className="divide-y divide-slate-800/80">
                {rows.map(({ sec, key, done, time, span }) => (
                  <li key={sec.id} className={`py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 ${done ? 'opacity-55' : ''}`} data-testid={`section-row-${key}`}>
                    <div className="min-w-[14rem] flex-1">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-4 h-4 mt-0.5 accent-emerald-400 shrink-0"
                          checked={done}
                          onChange={(e) => setDone(course.id, sec, e.target.checked)}
                          aria-label={`Mark ${sec.title} finished`}
                        />
                        <span className="min-w-0">
                          <span className={`block text-xs font-semibold text-slate-100 ${done ? 'line-through' : ''}`}>{sec.title}</span>
                          <span className="block text-xs text-slate-400 tabular-nums">
                            {[
                              sec.label,
                              basis !== 'lectures' ? sec.pageText ?? '' : '',
                              plural(sec.pages, 'page'),
                              plural(sec.problems, 'problem'),
                              plural(sec.examples, 'example'),
                              basis !== 'book' ? sec.lectures : '',
                              basis !== 'book' && sec.lectureCount ? `${fmtHM(sec.lecHours)} of video` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                      </label>
                      {sec.gap && (
                        <details className="ml-6 mt-0.5 text-xs text-slate-400">
                          <summary className="cursor-pointer text-slate-300">Book note</summary>
                          <p className="mt-1 max-w-xl">{sec.gap}</p>
                        </details>
                      )}
                    </div>

                    {!done && (
                      <button
                        type="button"
                        onClick={() => startTimer({ label: sec.title, subjectId: subjectOf(course.id), taskId: sectionTask(key) })}
                        disabled={!!timer && !onBreak(timer)}
                        aria-label={`${timer?.taskId === sectionTask(key) ? 'Timing…' : 'Time it'}: ${sec.title}`}
                        title={timer && !onBreak(timer) ? 'A timer is already running' : 'Start the study timer for this section, so your pace can be learned'}
                        className="px-2 py-1 rounded-md border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                      >
                        {timer?.taskId === sectionTask(key) ? 'Timing…' : 'Time it'}
                      </button>
                    )}

                    {done && justTicked.has(key) && (
                      <button type="button" onClick={() => setDone(course.id, sec, false)} aria-label={`Undo: mark ${sec.title} not finished`} className="px-2 py-1 rounded-md border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800">
                        Undo
                      </button>
                    )}

                    <div role="group" aria-label={`Depth for ${sec.title}`} className="flex rounded-lg border border-slate-700 overflow-hidden text-xs">
                      {DEPTHS.map((d) => (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={time.depth === d}
                          onClick={() => setDepth(key, d)}
                          className={`px-2 py-1 ${time.depth === d ? 'bg-accent-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
                        >
                          {DEPTH_INFO[d].label}
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center gap-1 text-xs text-slate-400">
                      <input
                        type="number"
                        min={0}
                        step={0.25}
                        className={`${field} w-16`}
                        placeholder={String(time.base)}
                        value={prefs.hours[key] ?? ''}
                        onChange={(e) => setHours(key, e.target.value)}
                        aria-label={`Hours for ${sec.title} before depth (leave empty to estimate)`}
                      />
                      h base
                    </label>

                    <div className="w-28 text-right tabular-nums">
                      <div className="text-xs font-semibold text-slate-100" data-testid={`section-hours-${key}`}>{fmtHM(time.hours)}</div>
                      <div className="text-xs text-slate-400">
                        {done ? 'finished' : time.empty ? 'not scheduled' : span ? (span.first === span.last ? fmtDay(span.first).replace(/, \d{4}$/, '') : `${fmtDay(span.first).replace(/, \d{4}$/, '')} → ${fmtDay(span.last).replace(/, \d{4}$/, '')}`) : ''}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {isOpen && hidden > 0 && (
              <button type="button" onClick={() => setShowDone(true)} className="text-xs text-slate-400 hover:text-slate-200 underline">
                {hidden} finished {hidden === 1 ? 'section is' : 'sections are'} hidden. Show {hidden === 1 ? 'it' : 'them'}
              </button>
            )}
          </section>
        )
      })}

      {view === 'days' && <section className={`${card} space-y-3`} data-testid="sections-days">
        <h2 className="section-title">Day by day</h2>
        {days.length === 0 ? (
          <p className="text-xs text-slate-400">Nothing left to schedule.</p>
        ) : (
          <ul className="space-y-2">
            {days.map((d) => (
              <li key={d.date} className="rounded-xl border border-slate-800 bg-[#090707] p-3" data-testid="sections-day">
                <div className="flex items-center justify-between text-xs">
                  <strong className="text-slate-100">{d.date === todayISO ? 'Today · ' : ''}{fmtDay(d.date)}</strong>
                  <span className="tabular-nums text-slate-400">{fmtHM(d.hours)} of {fmtHM(d.capacity)}</span>
                </div>
                <ul className="mt-2 space-y-1">
                  {d.items.map((it) => {
                    const course = byId.get(it.courseId)
                    const sec = sectionOf(it.courseId, it.sectionId)
                    return (
                      <li key={`${it.courseId}:${it.sectionId}`} className="flex items-center gap-2 text-xs text-slate-200">
                        <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: course?.color }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="text-slate-400">{course?.name.split(' (')[0].split(' — ')[0]}: </span>
                          {sec?.title ?? it.sectionId}
                        </span>
                        {KIND_LABEL[it.kind] && <span className="text-xs text-slate-400">{KIND_LABEL[it.kind]}</span>}
                        <span className="tabular-nums text-slate-300">{fmtHM(it.hours)}</span>
                      </li>
                    )
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {plan.days.length > dayLimit && (
          <button type="button" onClick={() => setDayLimit(dayLimit + 21)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800">
            Show 3 more weeks ({plan.days.length - dayLimit} days left)
          </button>
        )}
      </section>}
    </div>
  )
}

/** How your timed sections compare with the estimate, and the choice to plan at your own pace. */
function PaceNote({ course, prefs, sessions, onPace }: { course: CourseDef; prefs: SectionPrefs; sessions: { taskId?: string; minutes: number }[]; onPace: (pace: Record<string, number>) => void }) {
  const { samples, ratio } = sectionPace(course, prefs, sessions)
  const used = prefs.pace[course.id]
  const without = Object.fromEntries(Object.entries(prefs.pace).filter(([id]) => id !== course.id))
  const button = 'px-2 py-1 rounded-md border border-slate-700 text-slate-200 font-semibold hover:bg-slate-800'
  if (!samples && !used) return null
  // worth offering when it would change the estimates by a tenth or more
  const offer = ratio !== null && Math.abs(ratio - (used ?? 1)) >= 0.1
  return (
    <div role="status" data-testid={`pace-${course.id}`} className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
      {used ? <span>Estimates use your pace: {used}× the standard.</span> : null}
      {offer ? <span>Your {samples} timed sections took {ratio}× the standard estimate.</span> : null}
      {offer && <button type="button" className={button} onClick={() => onPace({ ...prefs.pace, [course.id]: ratio! })}>Plan at this pace</button>}
      {used ? <button type="button" className={button} onClick={() => onPace(without)}>Use the standard estimate</button> : null}
      {ratio === null && !used && <span>{samples} of {PACE_SAMPLES} finished sections timed. {PACE_SAMPLES - samples} more and your pace can be worked out.</span>}
      {ratio !== null && !offer && !used && <span>Your timed sections match the estimate.</span>}
    </div>
  )
}
