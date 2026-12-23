import { useState } from 'react'

/** First run of the Course planner: which courses, from when, how long a day, and when the exams are. */

export interface SetupCourse { id: string; name: string; source: string; hrs: number; color: string; active: boolean }
export interface SetupChoice { courseIds?: string[]; startDate: string; hours?: number; exams?: Record<string, string> }

const field = 'rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 tabular-nums'

export default function SetupWizard({ courses, today, onDone }: { courses: SetupCourse[]; today: string; onDone: (choice: SetupChoice) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const [exams, setExams] = useState<Record<string, string>>({})
  const [startDate, setStartDate] = useState(today)
  const [hours, setHours] = useState('3')
  const [error, setError] = useState('')
  const example = courses.filter((c) => c.active)

  const create = () => {
    const h = Number(hours)
    if (!picked.length) return setError('Choose at least one course.')
    if (!startDate) return setError('Choose the day you want to start.')
    if (!Number.isFinite(h) || h < 0.5 || h > 16) return setError('Daily hours must be between 0.5 and 16.')
    onDone({ courseIds: picked, startDate, hours: h, exams: Object.fromEntries(picked.filter((id) => exams[id]).map((id) => [id, exams[id]])) })
  }

  return (
    <section aria-labelledby="setup-h" data-testid="setup-wizard" className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5">
      <div>
        <h2 id="setup-h" className="text-lg font-semibold text-zinc-100">Set up your plan</h2>
        <p className="mt-1 max-w-xl text-sm text-zinc-400">
          Choose what you are studying and how long you have each day. You can change all of this later in the Setup tab.
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-zinc-200">Courses</legend>
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {courses.map((c) => {
            const on = picked.includes(c.id)
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <label className="flex min-w-[14rem] flex-1 cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400"
                    checked={on}
                    onChange={(e) => { setError(''); setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id))) }}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-zinc-100">
                      <span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                    <span className="block text-xs text-zinc-400">{c.source} · {Math.round(c.hrs)} h of video</span>
                  </span>
                </label>
                {on && (
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    Exam (optional)
                    <input type="date" className={field} value={exams[c.id] ?? ''} onChange={(e) => setExams((x) => ({ ...x, [c.id]: e.target.value }))} aria-label={`Exam date for ${c.name}`} />
                  </label>
                )}
              </li>
            )
          })}
        </ul>
      </fieldset>

      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-sm text-zinc-300">
          Start on
          <input type="date" className={field} value={startDate} onChange={(e) => { setError(''); setStartDate(e.target.value) }} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-zinc-300">
          Hours of lectures a day
          <input type="number" min="0.5" max="16" step="0.5" className={`${field} w-28`} value={hours} onChange={(e) => { setError(''); setHours(e.target.value) }} />
        </label>
      </div>

      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={create} className="rounded-lg bg-accent-600 px-4 py-2 text-sm font-semibold text-white hover:bg-accent-700">
          Create my plan
        </button>
        <button type="button" onClick={() => onDone({ startDate: startDate || today })} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
          Use the example plan
        </button>
        <span className="text-xs text-zinc-400">
          The example is {example.length} courses at 5 hours a day. Already have a plan? Sign in, or use More, then Load backup.
        </span>
      </div>
    </section>
  )
}
