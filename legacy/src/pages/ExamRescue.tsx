/** Exam rescue plan: the exam date, the hours you have and what each unit is worth, turned into what to study and when. */
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAppData } from '../store/store'
import { useSubjects } from '../data/subjects'
import { saveExamPlan } from '../store/actions'
import { buildIndex } from '../lib/derive'
import { PRIORITY_RANK, topicEstimate, topicTitle } from '../lib/workload'
import { lastAttemptByQuestion } from '../lib/questions'
import { comingUp } from '../lib/assessments'
import { rescuePlan, type PlannedTopic, type RescueLevel, type RescueTopic } from '../lib/rescue'
import { fmtDay, fmtWeekday, todayKey } from '../lib/dates'
import { fmtH } from '../lib/duration'
import { plural } from '../lib/text'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState, Field, PageHeader, Select } from '../components/ui/Primitives'

const GROUPS: { level: RescueLevel; title: string; hint: string }[] = [
  { level: 'deep', title: 'Study deeply', hint: 'Read closely and work through the examples and problems.' },
  { level: 'standard', title: 'Study normally', hint: 'Read once, with notes.' },
  { level: 'skim', title: 'Skim', hint: 'Headings, definitions and summaries only.' },
  { level: 'skip', title: 'Left out', hint: 'No time for these. Look at them only if you get ahead.' },
]

export function ExamRescue() {
  const data = useAppData()
  const subjects = useSubjects().filter((s) => data.syllabi[s.id]?.units.length)
  const [params, setParams] = useSearchParams()
  const today = todayKey()
  const sid = subjects.find((s) => s.id === params.get('subject'))?.id ?? subjects[0]?.id
  const header = <PageHeader title="Exam rescue plan" description="Short on time? Say when the exam is, how long you can study and what each unit is worth, and see what to study, skim or leave." />

  if (!sid) {
    return (
      <div>
        {header}
        <div className="card card-pad">
          <EmptyState title="No syllabus yet" action={<ButtonLink variant="primary" to="/subjects">Go to Subjects</ButtonLink>}>The plan is made from a subject’s units and topics, so import a syllabus first.</EmptyState>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {header}
      {/* keyed by subject so the typed values belong to the one shown */}
      <Planner key={sid} sid={sid} today={today} subjects={subjects} onSubject={(id) => setParams({ subject: id }, { replace: true })} />
    </div>
  )
}

function Planner({ sid, today, subjects, onSubject }: { sid: string; today: string; subjects: { id: string; name: string }[]; onSubject: (id: string) => void }) {
  const data = useAppData()
  const saved = data.prefs.examPlans?.[sid]
  const units = data.syllabi[sid].units
  const examFromMarks = comingUp(data.prefs.assessments, today).find((a) => a.subjectId === sid && !a.overdue && (a.kind === 'midsem' || a.kind === 'endsem' || a.kind === 'quiz'))?.date
  // a saved date that has passed gives way to the next dated test
  const [date, setDate] = useState(saved?.date && (saved.date >= today || !examFromMarks) ? saved.date : (examFromMarks ?? ''))
  const [hours, setHours] = useState(String(saved?.hours ?? 2))
  const [marks, setMarks] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(saved?.marks ?? {}).map(([k, v]) => [k, String(v)])))

  const numbers = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.trim() !== '' && Number(v) >= 0).map(([k, v]) => [k, Number(v)]))
  const hoursNum = Math.min(16, Math.max(0, Number(hours) || 0))
  const keep = (d: string, h: string, m: Record<string, string>) => saveExamPlan(sid, { date: d, hours: Number(h) || 0, marks: numbers(m) })

  const topics = useMemo<RescueTopic[]>(() => {
    const last = lastAttemptByQuestion(data.attempts)
    const wrong = new Set<string>()
    for (const q of data.questions) if (q.topicId && last.get(q.id)?.result === 'incorrect') wrong.add(q.topicId)
    return (buildIndex(data.syllabi).bySubject.get(sid) ?? []).map(({ topic, unit }) => ({
      id: topic.id,
      title: topicTitle(topic),
      unitId: unit.id,
      unitTitle: `${unit.label}${unit.title ? `: ${unit.title}` : ''}`,
      minutes: topicEstimate(data.topicMeta[topic.id], topic),
      done: data.progress[topic.id]?.status === 'completed',
      priority: PRIORITY_RANK[data.topicMeta[topic.id]?.priority ?? 'normal'],
      weak: wrong.has(topic.id),
    }))
  }, [sid, data.syllabi, data.topicMeta, data.progress, data.attempts, data.questions])

  const plan = date && date >= today && hoursNum > 0 ? rescuePlan({ topics, unitMarks: numbers(marks), today, examDate: date, minutesPerDay: hoursNum * 60 }) : null
  const byId = new Map(plan?.topics.map((t) => [t.id, t]))

  return (
    <>
      <section aria-label="Exam details" className="card card-pad space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Subject">
            <Select value={sid} onChange={(e) => onSubject(e.target.value)}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Exam date"><input type="date" className="field" min={today} value={date} onChange={(e) => { setDate(e.target.value); keep(e.target.value, hours, marks) }} /></Field>
          <Field label="Hours a day"><input type="number" inputMode="decimal" min={0.5} max={16} step={0.5} className="field" value={hours} onChange={(e) => { setHours(e.target.value); keep(date, e.target.value, marks) }} /></Field>
        </div>
        <fieldset>
          <legend className="text-[13px] font-medium text-zinc-300">Marks for each unit</legend>
          <p className="mt-0.5 text-[12px] text-zinc-500">Optional. Leave a unit empty if you don’t know (it counts as average); put 0 if it isn’t in this exam.</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {units.map((u) => (
              <li key={u.id} className="flex items-center gap-2">
                <input id={`m-${u.id}`} type="number" inputMode="numeric" min={0} max={1000} className="field w-20 shrink-0" value={marks[u.id] ?? ''} onChange={(e) => { const m = { ...marks, [u.id]: e.target.value }; setMarks(m); keep(date, hours, m) }} />
                <label htmlFor={`m-${u.id}`} className="min-w-0 text-[13px] text-zinc-400">{u.label}{u.title ? `: ${u.title}` : ''} <span className="text-zinc-500">({plural(u.topics.length, 'topic')})</span></label>
              </li>
            ))}
          </ul>
        </fieldset>
      </section>

      {!date ? <p className="text-sm text-zinc-400">Choose the exam date to see the plan.</p>
        : date < today ? <p className="text-sm text-zinc-400">That date has passed.</p>
        : !plan ? <p className="text-sm text-zinc-400">Enter how many hours a day you can study.</p>
        : (
          <>
            <p role="status" className="text-sm text-zinc-300">
              {plural(plan.studyDays, 'study day')}, {fmtH(plan.budgetMin)} in all.
              {plan.revisionDay ? ` ${fmtDay(plan.revisionDay)} is kept for revision.` : ''}
              {plan.marks ? ` The plan reaches topics worth ${plan.marks.covered} of ${plan.marks.total} marks.` : ''}
              {plan.done.length ? ` ${plural(plan.done.length, 'finished topic')} not repeated.` : ''}
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              {GROUPS.map((g) => <Group key={g.level} {...g} topics={plan.topics.filter((t) => t.level === g.level)} />)}
            </div>
            <section aria-labelledby="days-h" className="card card-pad">
              <h2 id="days-h" className="section-title">Day by day</h2>
              <ol className="mt-3 divide-y divide-zinc-800">
                {plan.days.filter((d) => d.items.length).map((d) => (
                  <li key={d.date} className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
                    <span className="text-[13px] font-medium text-zinc-200">{d.date === today ? 'Today' : `${fmtWeekday(d.date)}, ${fmtDay(d.date)}`}</span>
                    <span className="min-w-0 space-y-1">
                      {d.items.map((i) => (
                        <span key={i.topicId} className="flex items-baseline justify-between gap-3">
                          <Link to={`/topics/${encodeURIComponent(i.topicId)}`} className="min-w-0 break-words text-[13px] text-zinc-300 hover:text-accent-200 hover:underline">{byId.get(i.topicId)?.title}{i.part ? ' (part)' : ''}</Link>
                          <span className="num shrink-0 text-[12px] text-zinc-500">{fmtH(i.minutes)}</span>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ol>
              {plan.revisionDay && <p className="mt-2 text-[13px] text-zinc-400">{fmtDay(plan.revisionDay)}: revision. Go over what you studied deeply, then retry the questions you got wrong.</p>}
            </section>
          </>
        )}
    </>
  )
}

function Group({ title, hint, topics, level }: { title: string; hint: string; topics: PlannedTopic[]; level: RescueLevel }) {
  const units = [...new Set(topics.map((t) => t.unitTitle))]
  return (
    <section className="card card-pad">
      <h2 className="section-title">{title} ({topics.length})</h2>
      <p className="mt-1 text-[12px] text-zinc-500">{hint}</p>
      {units.map((u) => (
        <div key={u} className="mt-3">
          <h3 className="text-[12px] font-medium text-zinc-400">{u}</h3>
          <ul className="mt-1 space-y-1">
            {topics.filter((t) => t.unitTitle === u).map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-3">
                <Link to={`/topics/${encodeURIComponent(t.id)}`} className="min-w-0 break-words text-[13px] text-zinc-200 hover:text-accent-200 hover:underline">{t.title}{t.weak ? <span className="text-marigold-400"> (got wrong)</span> : null}</Link>
                {level !== 'skip' && <span className="num shrink-0 text-[12px] text-zinc-500">{fmtH(t.minutes)}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
