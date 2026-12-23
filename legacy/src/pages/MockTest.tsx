import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CircleCheck, CircleX, Clock, Play } from 'lucide-react'
import type { MockRecord, Question, SubjectId } from '../types/models'
import { useAppData } from '../store/store'
import { saveMockResult } from '../store/actions'
import { useSubjects } from '../data/subjects'
import { useLinkedBookIds } from '../lib/bookFiles'
import { gradeMock, loadRun, mockPool, saveRun, secondsLeft, weakUnits, type MockRun } from '../lib/mock'
import { autoGraded } from '../lib/questions'
import { buildIndex, unitDisplay } from '../lib/derive'
import { fmtDateTime } from '../lib/dates'
import { uid } from '../lib/id'
import { plural } from '../lib/text'
import { Button, ButtonLink } from '../components/ui/Button'
import { Field, PageHeader, Select, Stat } from '../components/ui/Primitives'
import { useConfirm } from '../components/ui/Dialog'
import { Markdown } from '../components/ui/Markdown'
import { BookRefNote } from '../components/questions/BookRefNote'
import { QUESTION_TABS, SectionTabs } from '../components/layout/SectionTabs'

const COUNTS = [5, 10, 20, 30]
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

function pick<T>(list: T[], n: number): T[] {
  const x = [...list]
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[x[i], x[j]] = [x[j], x[i]]
  }
  return x.slice(0, n)
}

/** Timed mock tests: choose a subject, how many questions and how long; results keep your score, time and weak units. */
export function MockTest() {
  const data = useAppData()
  const [run, setRun] = useState<MockRun | null>(loadRun)
  const [shownId, setShownId] = useState<string | null>(null)

  const keep = (next: MockRun | null) => {
    saveRun(next)
    setRun(next)
  }
  const finish = (r: MockRun) => {
    saveMockResult(r)
    keep(null)
    setShownId(r.id)
    window.scrollTo({ top: 0 })
  }
  const submit = (at: number) => {
    if (!run) return
    const done = { ...run, submittedAt: at }
    // Anything the app cannot mark itself is marked by you first.
    if (gradeMock(done, data.questions).some((m) => !autoGraded(m.q))) {
      keep(done)
      window.scrollTo({ top: 0 })
    } else finish(done)
  }

  if (run && run.submittedAt === null) return <Sitting run={run} questions={data.questions} onChange={keep} onSubmit={submit} />
  if (run) return <Marking run={run} questions={data.questions} onChange={keep} onSave={() => finish(run)} />
  const shown = shownId ? data.prefs.mocks?.[shownId] : undefined
  if (shown) return <Result record={shown} onBack={() => setShownId(null)} />
  return <Setup onStart={keep} onOpen={setShownId} />
}

function Setup({ onStart, onOpen }: { onStart: (r: MockRun) => void; onOpen: (id: string) => void }) {
  const data = useAppData()
  const subjects = useSubjects()
  const linked = useLinkedBookIds()
  const [subjectId, setSubjectId] = useState<SubjectId | ''>('')
  const [count, setCount] = useState(10)
  const [minutes, setMinutes] = useState('20')
  const pool = subjectId && linked ? mockPool(data.questions, subjectId, linked) : []
  const mins = Math.round(Number(minutes))
  const ready = pool.length > 0 && mins >= 1 && mins <= 300
  const history = Object.values(data.prefs.mocks ?? {}).sort((a, b) => b.at.localeCompare(a.at))

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Question bank" description="Mock test: a set number of questions against the clock. Answers stay hidden until you submit." />
      <SectionTabs label="Question bank" tabs={QUESTION_TABS} />
      <form
        className="card card-pad space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready || !subjectId) return
          onStart({ id: uid('mock-'), subjectId, ids: pick(pool, count).map((q) => q.id), minutes: mins, startedAt: Date.now(), answers: {}, self: {}, submittedAt: null })
          window.scrollTo({ top: 0 })
        }}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Subject" htmlFor="mk-subject">
            <Select id="mk-subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value as SubjectId)}>
              <option value="">Choose a subject</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Questions" htmlFor="mk-count">
            <Select
              id="mk-count"
              value={count}
              onChange={(e) => {
                setCount(Number(e.target.value))
                setMinutes(String(Number(e.target.value) * 2))
              }}
            >
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Minutes" htmlFor="mk-min">
            <input id="mk-min" className="field" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^\d]/g, ''))} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-800 pt-4">
          <Button type="submit" variant="primary" icon={<Play size={15} />} disabled={!ready}>
            Start test
          </Button>
          <p className="min-w-0 flex-1 text-[13px] text-zinc-500">
            {!subjectId ? (
              'Choose a subject to begin.'
            ) : !linked ? (
              'Checking your questions…'
            ) : pool.length ? (
              pool.length < count ? `Only ${plural(pool.length, 'question')} can be asked, so the test will have that many.` : `${plural(pool.length, 'question')} to draw from.`
            ) : (
              <>
                No questions in this subject can be read on this device yet. <Link to={`/practice?subject=${subjectId}&type=book`} className="text-accent-300 hover:underline">Link a book's PDF</Link> or{' '}
                <Link to="/questions?new=1" className="text-accent-300 hover:underline">add your own</Link>.
              </>
            )}
          </p>
        </div>
      </form>

      {history.length > 0 && (
        <section aria-label="Past tests" className="mt-8">
          <h2 className="section-title mb-2">Past tests</h2>
          <ul className="card divide-y divide-zinc-800">
            {history.slice(0, 10).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.id)} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-zinc-800/40">
                  <span>{subjects.find((s) => s.id === r.subjectId)?.name ?? r.subjectId.toUpperCase()}</span>
                  <span className="num text-zinc-400">
                    {r.correct}/{r.total} in {clock(r.tookSec)} · {fmtDateTime(r.at)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function Sitting({ run, questions, onChange, onSubmit }: { run: MockRun; questions: Question[]; onChange: (r: MockRun) => void; onSubmit: (at: number) => void }) {
  const confirm = useConfirm()
  const [i, setI] = useState(0)
  const [now, setNow] = useState(Date.now)
  const left = secondsLeft(run, now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (left === 0) onSubmit(run.startedAt + run.minutes * 60000)
  }, [left === 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = run.ids.map((id) => questions.find((q) => q.id === id)).filter((q): q is Question => !!q)
  const q = list[Math.min(i, list.length - 1)]
  const answered = list.filter((x) => (run.answers[x.id] ?? '').trim()).length
  const set = (v: string) => onChange({ ...run, answers: { ...run.answers, [q.id]: v } })

  const end = async () => {
    const blank = list.length - answered
    if (
      await confirm({
        title: 'Submit the test?',
        message: blank ? `${plural(blank, 'question')} ${blank === 1 ? 'has' : 'have'} nothing written. You can still mark ones you worked on paper.` : 'You have written something for every question.',
        confirmLabel: 'Submit',
      })
    )
      onSubmit(Math.min(Date.now(), run.startedAt + run.minutes * 60000))
  }

  if (!q) return null
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="sr-only">Mock test</h1>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span role="timer" aria-label="Time left" className={`num flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[15px] font-semibold ${left <= 60 ? 'border-red-500/60 text-red-300' : 'border-zinc-700 text-zinc-100'}`}>
          <Clock size={15} aria-hidden /> {clock(left)}
        </span>
        <span className="text-[13px] text-zinc-400">
          {answered} of {list.length} written
        </span>
        <Button className="ml-auto" size="sm" variant="primary" onClick={() => void end()}>
          Submit test
        </Button>
      </div>
      <nav aria-label="Questions in this test" className="mb-3 flex flex-wrap gap-1">
        {list.map((x, n) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setI(n)}
            aria-current={x.id === q.id ? 'true' : undefined}
            aria-label={`Question ${n + 1}${(run.answers[x.id] ?? '').trim() ? ', written' : ''}`}
            className={`num h-8 min-w-8 rounded-md border px-1.5 text-[13px] ${x.id === q.id ? 'border-accent-400 text-zinc-50' : 'border-zinc-700 text-zinc-400'} ${(run.answers[x.id] ?? '').trim() ? 'bg-accent-600/25' : ''}`}
          >
            {n + 1}
          </button>
        ))}
      </nav>
      <section className="card card-pad sm:p-6" aria-label={`Question ${list.indexOf(q) + 1} of ${list.length}`}>
        <div className="mb-2 text-[12.5px] text-zinc-500">
          Question {list.indexOf(q) + 1} of {list.length}
        </div>
        <Markdown text={q.statement} />
        {q.type === 'book' && <BookRefNote id={q.id} />}
        {q.type === 'mcq' && q.options ? (
          <fieldset className="mt-4 space-y-2">
            <legend className="sr-only">Options</legend>
            {q.options.map((o, n) => (
              <label key={n} className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-800 px-3 py-2.5">
                <input type="radio" name={q.id} className="mt-1 h-4 w-4 accent-accent-600" checked={run.answers[q.id] === String(n)} onChange={() => set(String(n))} />
                <Markdown text={o} className="min-w-0 flex-1 [&>*]:my-0" />
              </label>
            ))}
          </fieldset>
        ) : (
          <div className="mt-4">
            <label htmlFor="mk-answer" className="label">
              Your answer
            </label>
            {q.type === 'numerical' ? (
              <input id="mk-answer" className="field max-w-sm" inputMode="decimal" value={run.answers[q.id] ?? ''} onChange={(e) => set(e.target.value)} />
            ) : (
              <textarea id="mk-answer" className="field" rows={6} value={run.answers[q.id] ?? ''} onChange={(e) => set(e.target.value)} />
            )}
          </div>
        )}
        <div className="mt-5 flex justify-between border-t border-zinc-800 pt-4">
          <Button variant="ghost" icon={<ArrowLeft size={15} />} disabled={list.indexOf(q) === 0} onClick={() => setI(list.indexOf(q) - 1)}>
            Previous
          </Button>
          <Button variant="ghost" disabled={list.indexOf(q) === list.length - 1} onClick={() => setI(list.indexOf(q) + 1)}>
            Next <ArrowRight size={15} />
          </Button>
        </div>
      </section>
    </div>
  )
}

function Marking({ run, questions, onChange, onSave }: { run: MockRun; questions: Question[]; onChange: (r: MockRun) => void; onSave: () => void }) {
  const marked = gradeMock(run, questions)
  const mine = marked.filter((m) => !autoGraded(m.q))
  const waiting = mine.filter((m) => !run.self[m.q.id]).length
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Mark your answers" description="The app marks questions that have a key. For these, compare with the answer, your book or your notes and say how you did." />
      <ol className="space-y-3">
        {mine.map((m) => (
          <li key={m.q.id} className="card card-pad">
            <div className="mb-1 text-[12.5px] text-zinc-500">Question {run.ids.indexOf(m.q.id) + 1}</div>
            <Markdown text={m.q.statement} />
            <p className="mt-2 text-[13px] whitespace-pre-wrap text-zinc-400">{m.answer ? `You wrote: ${m.answer}` : 'You wrote nothing.'}</p>
            {m.q.answer && (
              <div className="mt-2 text-sm">
                <span className="text-zinc-500">Model answer</span>
                <Markdown text={m.q.answer} />
              </div>
            )}
            {m.q.solution && (
              <div className="mt-2 text-sm">
                <span className="text-zinc-500">Solution</span>
                <Markdown text={m.q.solution} />
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Your mark for question ${run.ids.indexOf(m.q.id) + 1}`}>
              {(['correct', 'incorrect'] as const).map((r) => (
                <Button
                  key={r}
                  size="sm"
                  variant={run.self[m.q.id] === r ? 'primary' : 'secondary'}
                  aria-pressed={run.self[m.q.id] === r}
                  icon={r === 'correct' ? <CircleCheck size={15} /> : <CircleX size={15} />}
                  onClick={() => onChange({ ...run, self: { ...run.self, [m.q.id]: r } })}
                >
                  {r === 'correct' ? 'Right' : 'Wrong'}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={onSave}>
          Save result
        </Button>
        {waiting > 0 && <span className="text-[13px] text-zinc-500">{plural(waiting, 'question')} not marked: they will not count as right.</span>}
      </div>
    </div>
  )
}

function Result({ record, onBack }: { record: MockRecord; onBack: () => void }) {
  const data = useAppData()
  const idx = buildIndex(data.syllabi)
  const weak = weakUnits(record).filter((u) => idx.units.has(u.unitId))
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Test result" description={fmtDateTime(record.at)} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Score" value={`${record.correct} / ${record.total}`} />
        <Stat label="Time taken" value={clock(record.tookSec)} hint={`of ${record.minutes} min`} />
        <Stat label="Percent" value={`${record.total ? Math.round((record.correct / record.total) * 100) : 0}%`} />
      </div>
      <section aria-label="Weak units" className="mt-6">
        <h2 className="section-title mb-2">Weak units</h2>
        {weak.length ? (
          <ul className="card divide-y divide-zinc-800">
            {weak.map((u) => (
              <li key={u.unitId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">{unitDisplay(idx.units.get(u.unitId)!.unit)}</span>
                <span className="num text-zinc-400">
                  {u.correct} of {u.total} right
                </span>
                <ButtonLink size="sm" to={`/practice?subject=${record.subjectId}&unit=${encodeURIComponent(u.unitId)}`}>
                  Practise
                </ButtonLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">{Object.keys(record.units).length ? 'No unit in this test fell below 60%.' : 'These questions are not linked to syllabus units, so there is no breakdown.'}</p>
        )}
      </section>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" onClick={onBack}>
          Back to mock tests
        </Button>
        <ButtonLink variant="ghost" to="/analytics">
          See progress
        </ButtonLink>
      </div>
    </div>
  )
}
