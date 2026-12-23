import { OldPlannerNote } from '../components/planner/OldPlannerNote'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Availability, PlanScope, SchedulePrefs } from '../types/models'
import { getState, useAppData } from '../store/store'
import { createPlan, DEFAULT_AVAILABILITY, DEFAULT_SCHEDULE_PREFS, scopeSubjects, simulateNewPlan, type PlanConfig } from '../store/planActions'
import { buildIndex } from '../lib/derive'
import { KINDS } from '../lib/workload'
import { endFor } from '../lib/schedule'
import { fmtH } from '../lib/duration'
import { fmtDay } from '../lib/dates'
import { Button } from '../components/ui/Button'
import { Field, PageHeader } from '../components/ui/Primitives'
import { useConfirm } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { AvailabilityFields, DurationPicker, PrefsFields, ScopePicker, addPerDay, useScopeTotals } from '../components/planner/PlanFields'
import { FeasibilityPanel } from '../components/planner/FeasibilityPanel'

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

function initialScope(params: URLSearchParams): PlanScope {
  const s = getState()
  const topic = params.get('topic')
  const subject = params.get('subject')
  if (topic) {
    const e = buildIndex(s.syllabi).byTopic.get(topic)
    if (e) return { subjects: { [e.subjectId]: [topic] }, kinds: [...KINDS] }
  }
  if (subject && s.subjects.some((x) => x.id === subject)) return { subjects: { [subject]: 'all' }, kinds: [...KINDS] }
  return { subjects: {}, kinds: [...KINDS] }
}

/**
 * New study plan. Nothing is filled in for you: no start date, no duration, no study hours. The preview appears once
 * the plan has a name, some work, dates and the time for every weekday; nothing is scheduled until Generate plan is
 * confirmed.
 */
export function PlanNew() {
  const data = useAppData()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const toast = useToast()
  const [params] = useSearchParams()
  const [name, setName] = useState('')
  const [scope, setScope] = useState<PlanScope>(() => initialScope(params))
  const [start, setStart] = useState('')
  const [days, setDays] = useState(0)
  // The weekday hours the user has typed (blank until then); the availability used is built from them.
  const [entered, setEntered] = useState<(number | undefined)[]>(() => Array(7).fill(undefined))
  const [availability, setAvailability] = useState<Availability>(() => ({ ...structuredClone(DEFAULT_AVAILABILITY), weekdayMin: [0, 0, 0, 0, 0, 0, 0] }))
  const onEnter = (d: number, m: number | undefined) => {
    setEntered((e) => e.map((x, i) => (i === d ? m : x)))
    setAvailability((a) => ({ ...a, weekdayMin: a.weekdayMin.map((x, i) => (i === d ? m ?? 0 : x)) }))
  }
  const [prefs, setPrefs] = useState<SchedulePrefs>(structuredClone(DEFAULT_SCHEDULE_PREFS))
  const [advanced, setAdvanced] = useState(false)
  const totals = useScopeTotals(scope)
  // Subjects in the plan: chosen directly, or through questions from one of their books.
  const subjectsChosen = scopeSubjects(scope)

  const cfg: PlanConfig = { name, scope, start, durationDays: days, availability, prefs }
  // What is still to choose, in the order of the form.
  const missing = [
    !name.trim() && 'a plan name',
    !subjectsChosen.length && 'subjects, topics or books',
    !start && 'a start date',
    !(days > 0) && 'a duration',
    entered.some((m) => m === undefined) && 'your study time for every weekday (0:00 for a rest day)',
  ].filter((x): x is string => !!x)
  const ready = missing.length === 0
  const debounced = useDebounced(cfg, 200)
  const debouncedReady = useDebounced(ready, 200)
  const sim = useMemo(() => (debouncedReady && ready ? simulateNewPlan(data, debounced) : undefined), [data, debounced, debouncedReady, ready])
  const end = start && days > 0 ? endFor(start, days) : ''

  const create = async (draft: boolean) => {
    if (!ready) return toast(`Still to choose: ${missing.join(', ')}.`, 'error')
    const s = simulateNewPlan(getState(), cfg)
    if (!draft && s.feasibility.totalMin === 0) return toast('There is no remaining workload in this selection.', 'error')
    if (!draft) {
      const f = s.feasibility
      const dates = [...new Set(s.sessions.map((x) => x.date))]
      const ok = await confirm({
        title: f.feasible ? 'Generate this plan?' : 'Generate a plan that does not fit?',
        message: (
          <div className="space-y-2">
            <p>
              {fmtH(f.totalMin)} of work over {dates.length} study {dates.length === 1 ? 'day' : 'days'}, {s.sessions.length} sessions, from {dates[0] ? fmtDay(dates[0]) : fmtDay(start)} to{' '}
              {f.expectedEnd ? fmtDay(f.expectedEnd) : fmtDay(end)}. {fmtH(f.availableMin)} is available before {fmtDay(end)}.
            </p>
            {!f.feasible && (
              <p>
                It needs {fmtH(f.shortageMin)} more than your available time. Every day stays within your availability, so the schedule runs until{' '}
                {f.expectedEnd ? fmtDay(f.expectedEnd) : 'later'}; the deadline stays {fmtDay(end)} and the plan will show as behind.
              </p>
            )}
            <p className="text-zinc-400">These sessions are added to your calendar. You can move, edit or delete any of them afterwards.</p>
          </div>
        ),
        confirmLabel: f.feasible ? 'Confirm and schedule' : 'Schedule anyway',
      })
      if (!ok) return
    }
    const id = createPlan({ ...cfg, name: name.trim() }, { draft })
    toast(draft ? 'Draft saved. Nothing is scheduled until you generate it.' : 'Plan scheduled')
    navigate(`/planner/${id}`)
  }

  return (
    <div>
      <OldPlannerNote />
      <PageHeader title="New study plan" description="Choose the work, the dates and the time you have. The preview uses your reading-hour estimates and the durations you entered for resources; nothing is scheduled until you generate the plan and confirm." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="space-y-2">
            <h2 className="section-title">1. What to study</h2>
            <Field label="Plan name" htmlFor="plan-name">
              <input id="plan-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. End-semester revision" />
            </Field>
            <ScopePicker scope={scope} onChange={setScope} />
            <p className="text-[12.5px] text-zinc-500">
              Selected: <span className="num text-zinc-200">{fmtH(totals.remainingMin)}</span> of remaining work in {totals.items} items. Work already done is left out.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="section-title">2. When</h2>
            <DurationPicker start={start} days={days} onChange={(s, d) => { setStart(s); setDays(d) }} />
          </section>
          <section className="space-y-2">
            <h2 className="section-title">3. Your time</h2>
            <AvailabilityFields value={availability} onChange={setAvailability} entered={entered} onEnter={onEnter} />
          </section>
          <section>
            <button type="button" onClick={() => setAdvanced((v) => !v)} className="flex items-center gap-1 text-[13px] font-medium text-zinc-300 hover:text-zinc-50" aria-expanded={advanced}>
              {advanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Scheduling preferences (optional)
            </button>
            {advanced && <div className="mt-2"><PrefsFields value={prefs} onChange={setPrefs} subjects={subjectsChosen} /></div>}
          </section>
          <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-3">
            <Button variant="primary" onClick={() => create(false)}>Generate plan</Button>
            <Button onClick={() => create(true)}>Save as draft</Button>
            <Button variant="ghost" onClick={() => navigate(-1)}>Cancel</Button>
          </div>
        </div>

        <div className="xl:sticky xl:top-12 xl:self-start">
          <h2 className="section-title mb-2">Schedule preview</h2>
          {sim && ready ? (
            <FeasibilityPanel
              sim={sim}
              end={end}
              onUseDays={(d) => setDays(d)}
              onAddPerDay={(m) => setAvailability((a) => addPerDay(a, m))}
            />
          ) : (
            <div className="rounded-md border border-dashed border-zinc-700 px-3 py-6 text-center text-[13px] text-zinc-500">
              {ready ? 'Working out the preview…' : <>Nothing is scheduled yet. To see a preview, choose {missing.join(', ')}.</>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
