import { useEffect, useMemo, useState } from 'react'
import { useToday } from '../lib/useToday'
import { deleteSession } from '../store/timer'
import { CalibrationPanel } from '../components/analytics/CalibrationPanel'
import { Link } from 'react-router-dom'
import type { AppData } from '../types/models'
import { setSlice, useAppData } from '../store/store'
import { useToast } from '../components/ui/Toast'
import { useSubjects } from '../data/subjects'
import { daySeries } from '../lib/progress'
import { useSubjectNumbers } from '../courseplanner/useSubjectNumbers'
import type { SubjectNumbers } from '../lib/subjectNumbers'
import { buildIndex } from '../lib/derive'
import { weakSpots } from '../lib/weak'
import { addDays, fmtDay, fmtWeekday, weekStart } from '../lib/dates'
import { fmtH } from '../lib/duration'
import { ProgressBar } from '../components/ui/Primitives'

/**
 * Progress, kept simple: how much is done overall, per subject (topics read, resources, questions), study time over
 * the last two weeks, and how your Course Planner is going. Everything you track is counted; nothing else is shown.
 */
export function Analytics() {
  const data = useAppData()
  const subjects = useSubjects()
  const today = useToday()
  const rows = useMemo(() => subjectRows(data, subjects.map((s) => s.id)), [data, subjects])
  const numbersFor = useSubjectNumbers()
  const numbers = new Map<string, SubjectNumbers>(numbersFor ? subjects.map((s) => [s.id, numbersFor(s.id)]) : [])
  const lectures = [...numbers.values()].reduce((a, n) => ({ done: a.done + n.lectures.done, total: a.total + n.lectures.total, watched: a.watched + n.watched, hours: a.hours + n.hours }), { done: 0, total: 0, watched: 0, hours: 0 })
  // The questions of your syllabus. Whatever else your books hold is only mentioned.
  const q = [...numbers.values()].reduce((a, n) => ({ done: a.done + n.questions.done, total: a.total + n.questions.total }), { done: 0, total: 0 })
  const more = Math.max(0, data.questions.length - q.total)
  const [picked, setPicked] = useState<string | null>(null)
  const days = useMemo(() => daySeries(data, addDays(today, -13), today, undefined, today), [data, today])
  const ws = weekStart(today)
  const thisWeek = days.filter((d) => d.date >= ws).reduce((n, d) => n + d.actualMin, 0)
  const lastWeek = days.filter((d) => d.date < ws && d.date >= addDays(ws, -7)).reduce((n, d) => n + d.actualMin, 0)
  const studiedDays = days.filter((d) => d.date >= ws && d.actualMin > 0).length

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="page-title">Progress</h1>
              </div>

      <p aria-label="Summary" className="num flex flex-wrap gap-x-8 gap-y-2 text-[14px] text-zinc-400">
        {lectures.total > 0 && <span><b className={big}>{fmtH(lectures.watched * 60)}</b> of {fmtH(lectures.hours * 60)} watched</span>}
        {q.total > 0 && <span><b className={big}>{q.done.toLocaleString()}</b> of {q.total.toLocaleString()} syllabus questions done{more > 0 && <span className="text-zinc-500">, {more.toLocaleString()} more in your books</span>}</span>}
        <span><b className={big}>{fmtH(thisWeek)}</b> studied this week on {studiedDays} {studiedDays === 1 ? 'day' : 'days'}, {fmtH(lastWeek)} last week</span>
      </p>

      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="section-title">Study time, last 14 days</h2>
          <span className="num text-[12.5px] text-zinc-400">{fmtH(days.reduce((n, d) => n + d.actualMin, 0))} in all</span>
        </div>
        <StudyBars days={days.map((d) => ({ date: d.date, min: d.actualMin }))} today={today} picked={picked} onPick={(d) => setPicked(picked === d ? null : d)} />
        {picked && <DaySessions date={picked} />}
      </section>

      <Planned today={today} />

      <StudyNext />

      <section className="card overflow-hidden">
        <h2 className="section-title border-b border-zinc-800 px-3 py-2">By subject</h2>
        {rows.length === 0 ? (
          <p className="px-3 py-4 text-[13px] text-zinc-500">No subjects yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-stack w-full text-[13px] sm:min-w-[40rem]">
              <thead>
                <tr className="text-left text-[12px] text-zinc-500">
                  <th scope="col" className="px-3 py-2 font-medium">Subject</th>
                  <th scope="col" className="px-3 py-2 font-medium">Topics done</th>
                  <th scope="col" className="px-3 py-2 font-medium">Time studied</th>
                  <th scope="col" className="px-3 py-2 font-medium">Questions done</th>
                  <th scope="col" className="w-48 px-3 py-2 font-medium">Lectures watched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" data-main className="px-3 py-2 text-left font-normal">
                      <Link to={`/subjects/${r.id}`} className="flex items-center gap-2 text-zinc-100 hover:underline">
                        {subjects.find((s) => s.id === r.id)?.name}
                      </Link>
                    </th>
                    <td data-label="Topics done" className="num px-3 py-2 text-zinc-300">{r.topicTotal ? `${r.topicDone} of ${r.topicTotal}` : <span className="text-zinc-500">no syllabus</span>}</td>
                    <td data-label="Time studied" className="num px-3 py-2 text-zinc-300">{fmtH(r.minutes)}</td>
                    <td data-label="Questions" className="num px-3 py-2 text-zinc-300">{numbers.get(r.id)?.questions.total ? `${numbers.get(r.id)!.questions.done.toLocaleString()} of ${numbers.get(r.id)!.questions.total.toLocaleString()}` : <span className="text-zinc-500">none</span>}</td>
                    <td data-main className="px-3 py-2">
                      {numbers.get(r.id)?.lectures.total ? (
                        <div className="flex w-full items-center gap-2">
                          <ProgressBar value={(numbers.get(r.id)!.watched / numbers.get(r.id)!.hours) * 100} label={`Lectures watched, ${subjects.find((s) => s.id === r.id)?.name}`} />
                          <span className="num w-24 shrink-0 text-right text-[12px] text-zinc-400">{numbers.get(r.id)!.lectures.done} of {numbers.get(r.id)!.lectures.total}</span>
                        </div>
                      ) : <span className="text-zinc-500">–</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <details className="card overflow-hidden">
        <summary className="section-title cursor-pointer px-4 py-3.5 sm:px-5">Estimates and actual time</summary>
        <CalibrationPanel data={data} />
      </details>
    </div>
  )
}

/** Up to three units that need attention, with why. */
function StudyNext() {
  const data = useAppData()
  const subjects = useSubjects()
  const spots = useMemo(() => weakSpots(data), [data])
  return (
    <section aria-labelledby="next-h" className="card card-pad">
      <h2 id="next-h" className="section-title">Study next</h2>
      {!spots.length ? (
        <p className="mt-1 text-[13px] text-zinc-500">Nothing stands out yet. Wrong answers, missed recall points and units you skip past show up here.</p>
      ) : (
        <ol className="mt-2 divide-y divide-zinc-800">
          {spots.map((w) => (
            <li key={`${w.subjectId}:${w.unitId}`} className="py-2">
              <Link to={w.topicId ? `/topics/${encodeURIComponent(w.topicId)}` : `/subjects/${encodeURIComponent(w.subjectId)}`} className="block text-[13.5px] text-zinc-100 hover:text-accent-200">
                {subjects.find((s) => s.id === w.subjectId)?.short || subjects.find((s) => s.id === w.subjectId)?.name}, {w.unitLabel}
              </Link>
              <p className="text-[12px] text-zinc-500">{w.reasons.join(', ')}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

const big = 'mr-0.5 text-[17px] font-semibold text-zinc-50'

/** What was studied on the day you pressed. */
function DaySessions({ date }: { date: string }) {
  const data = useAppData()
  const subjects = useSubjects()
  const toast = useToast()
  const list = data.sessions.filter((s) => s.date === date && s.minutes > 0)
  return (
    <section aria-live="polite" aria-label={`Studied on ${fmtDay(date)}`} className="mt-4">
      <h3 className="mb-1.5 text-[14px] text-zinc-100">{fmtWeekday(date)}, {fmtDay(date)}</h3>
      {!list.length ? <p className="text-[13px] text-zinc-400">No study was recorded.</p> : (
        <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
          {list.map((s) => (
            <li key={s.id} className="flex min-h-11 items-center gap-3 px-3 py-1.5 text-[13.5px]">
              <span className="min-w-0 flex-1 truncate text-zinc-200">{(s.label ?? 'Study').replace(/^Course Planner: /, '')}<span className="text-zinc-500">{s.id.startsWith('cp:') ? ', ticked' : s.id.startsWith('pl:') ? ', played' : ''}{s.subjectId && !s.id.startsWith('cp:') ? `, ${subjects.find((x) => x.id === s.subjectId)?.short ?? ''}` : ''}</span></span>
              <span className="num text-zinc-300">{fmtH(s.minutes)}</span>
              {!s.id.startsWith('cp:') && <button type="button" className="min-h-9 text-[12.5px] text-zinc-400 underline underline-offset-4 hover:text-zinc-100" onClick={() => { deleteSession(s.id); toast('Study time deleted', 'info', { label: 'Undo', run: () => setSlice('sessions', (l) => [...l, s]) }) }}>Delete</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Each week's plan beside what was really studied in it. */
function Planned({ today }: { today: string }) {
  const data = useAppData()
  const [weeks, setWeeks] = useState<{ from: string; planned: number }[]>()
  useEffect(() => {
    let alive = true
    void import('../courseplanner/CourseFlow').then((m) => { if (alive) setWeeks(m.planWeeks()) }).catch(() => { if (alive) setWeeks([]) })
    return () => { alive = false }
  }, [data.coursePlan])
  if (!weeks?.length) return null
  const rows = weeks.map((w) => ({ ...w, studied: data.sessions.reduce((n, s) => n + (s.date >= w.from && s.date <= addDays(w.from, 6) ? s.minutes : 0), 0) / 60 }))
  const max = Math.max(...rows.map((r) => Math.max(r.planned, r.studied)), 1)
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="planned-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="planned-h" className="section-title">Planned and studied, by week</h2>
        <Link to="/course-planner?tab=eng-timeline" className="text-[13px] text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-zinc-100">Open the weeks</Link>
      </div>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.from} className="grid items-center gap-x-4 gap-y-1 text-[13px] sm:grid-cols-[13rem_minmax(0,1fr)_14rem]">
            <span className="text-zinc-300">{fmtDay(r.from)} to {fmtDay(addDays(r.from, 6))}</span>
            <span aria-hidden className="relative h-3 overflow-hidden rounded-sm bg-black/50">
              <span className="absolute inset-y-0 left-0 rounded-sm bg-[#4a413c]" style={{ width: `${(r.planned / max) * 100}%` }} />
              <span className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${(r.studied / max) * 100}%`, background: 'var(--silver)' }} />
            </span>
            <span className="num text-zinc-400">{fmtH(r.planned * 60)} planned{r.from <= today && <span className="text-zinc-100">, {fmtH(r.studied * 60)} studied</span>}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One bar per day; the hours are written under each bar, so nothing depends on reading the chart. */
function StudyBars({ days, today, picked, onPick }: { days: { date: string; min: number }[]; today: string; picked: string | null; onPick: (date: string) => void }) {
  const max = Math.max(60, ...days.map((d) => d.min))
  return (
    <ol className="grid grid-cols-7 gap-1.5 sm:grid-cols-14" aria-label="Study time per day">
      {days.map((d) => (
        <li key={d.date}>
          <button type="button" aria-expanded={picked === d.date} title={`${fmtWeekday(d.date)}, ${fmtDay(d.date)}: ${d.min ? fmtH(d.min) : 'nothing'} studied`} onClick={() => onPick(d.date)} className={`flex w-full flex-col items-center gap-1 rounded-md px-0.5 py-1.5 hover:bg-white/[0.05] ${picked === d.date ? 'bg-white/[0.07]' : ''}`}>
          <div className="flex h-20 w-full items-end border-b border-b-[var(--chart-axis)]" aria-hidden>
            <div className={`w-full rounded-t-[4px] ${d.date === today ? 'bg-accent-400' : 'bg-[var(--chart-series)]'}`} style={{ height: d.min ? `max(3px, ${(d.min / max) * 100}%)` : 0 }} />
          </div>
          <span className="num text-[12px] text-zinc-300">{d.min ? fmtH(d.min) : '–'}<span className="sr-only"> studied, </span></span>
          <span className={`text-[12px] ${d.date === today ? 'text-zinc-200' : 'text-zinc-500'}`}>{d.date === today ? 'Today' : `${fmtWeekday(d.date).slice(0, 2)} ${Number(d.date.slice(8))}`}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

interface SubjectRow { id: string; topicDone: number; topicTotal: number; minutes: number }

function subjectRows(data: AppData, order: string[]): SubjectRow[] {
  const idx = buildIndex(data.syllabi)
  return order.map((id) => {
    const topics = idx.bySubject.get(id) ?? []
    return {
      id,
      topicDone: topics.filter((e) => data.progress[e.topic.id]?.status === 'completed').length,
      topicTotal: topics.length,
      minutes: data.sessions.reduce((n, x) => n + (x.subjectId === id ? x.minutes : 0), 0),
    }
  })
}
