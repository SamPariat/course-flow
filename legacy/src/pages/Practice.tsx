import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CircleCheck, CircleX, FileQuestionMark, Play, RotateCcw, SkipForward, Target } from 'lucide-react'
import type { AttemptResult, Difficulty, ID, QuestionType, SubjectId } from '../types/models'
import { useAppData } from '../store/store'
import { buildIndex } from '../lib/derive'
import { DIFF_LABEL, DIFFICULTIES, lastAttemptByQuestion, questionTitle, QUESTION_TYPES, TYPE_LABEL, UNRATED, UNRATED_LABEL } from '../lib/questions'
import { bookParts, byBook, useBookOrder } from '../lib/bookQuestions'
import { loadPractice, savePractice, type PracticeSession as Session } from '../lib/practiceSession'
import { isBookmarked } from '../store/actions'
import { dueReviews } from '../lib/review'
import { todayKey } from '../lib/dates'
import { useLinkedBookIds } from '../lib/bookFiles'
import { plural } from '../lib/text'
import { Button, ButtonLink } from '../components/ui/Button'
import { EmptyState, Field, PageHeader, ProgressBar, Select, Stat } from '../components/ui/Primitives'
import { LocationFields, type Location } from '../components/common/LocationFields'
import { QuestionAttempt } from '../components/questions/QuestionAttempt'
import { QuestionBadges } from '../components/questions/QuestionRow'
import { BooksToLink } from '../components/questions/BookText'
import { QUESTION_TABS, SectionTabs } from '../components/layout/SectionTabs'

function shuffle<T>(a: T[]): T[] {
  const x = [...a]
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[x[i], x[j]] = [x[j], x[i]]
  }
  return x
}

export function Practice() {
  const data = useAppData()
  const [params] = useSearchParams()
  const idx = buildIndex(data.syllabi)
  const initialTopic = params.get('topic') ?? undefined
  const te = initialTopic ? idx.byTopic.get(initialTopic) : undefined
  const [loc, setLoc] = useState<Location>({
    subjectId: (te?.subjectId ?? params.get('subject') ?? undefined) as SubjectId | undefined,
    unitId: te?.unit.id ?? params.get('unit') ?? undefined,
    topicId: te ? initialTopic : undefined,
  })
  const [diffs, setDiffs] = useState<(Difficulty | typeof UNRATED)[]>(params.get('difficulty') ? [params.get('difficulty') as Difficulty] : [...DIFFICULTIES, UNRATED])
  const [types, setTypes] = useState<QuestionType[]>(params.get('type') ? [params.get('type') as QuestionType] : QUESTION_TYPES)
  const [pool, setPool] = useState<'all' | 'due' | 'unattempted' | 'incorrect' | 'bookmarked' | 'pyq'>(
    params.get('review') === '1' ? 'due' : params.get('status') === 'unattempted' ? 'unattempted' : params.get('status') === 'incorrect' ? 'incorrect' : params.get('bookmarked') === '1' ? 'bookmarked' : params.get('pyq') === '1' ? 'pyq' : 'all',
  )
  const [count, setCount] = useState('10')
  const [order, setOrder] = useState<'random' | 'order'>('random')
  const bookOrderMap = useBookOrder(data.questions.some((q) => q.type === 'book'))
  // A book question can be read here once the book's PDF is on this device, or you typed it in.
  const linked = useLinkedBookIds()
  const [unread, setUnread] = useState(false)
  const chapter = params.get('book') ? { book: params.get('book')!, key: params.get('chapter') ?? '' } : null
  const [session, setSession] = useState<Session | null>(null)
  const [answered, setAnswered] = useState(false)
  // A session left unfinished (reload, closed tab, another page) is offered again.
  const [paused, setPaused] = useState<Session | null>(() => loadPractice(new Set(data.questions.map((q) => q.id))))
  useEffect(() => {
    if (session) savePractice(session)
  }, [session])

  const last = useMemo(() => lastAttemptByQuestion(data.attempts), [data.attempts])
  // Taken when the page opens, so answering one does not change the list you are working through.
  const [due] = useState(() => new Set(dueReviews(data, todayKey()).questions))
  const matching = useMemo(
    () =>
      data.questions.filter((q) => {
        if (chapter) {
          const info = bookOrderMap?.get(q.id)
          if (!info || `${info.subject.subjectId}-${info.book.key}` !== chapter.book || (chapter.key && (info.row[2] || '0') !== chapter.key)) return false
        }
        if (loc.subjectId && q.subjectId !== loc.subjectId) return false
        if (loc.unitId && q.unitId !== loc.unitId && idx.byTopic.get(q.topicId ?? '')?.unit.id !== loc.unitId) return false
        if (loc.topicId && q.topicId !== loc.topicId) return false
        if (!diffs.includes(q.difficulty ?? UNRATED) || !types.includes(q.type)) return false
        if (pool === 'unattempted' && last.has(q.id)) return false
        if (pool === 'due' && !due.has(q.id)) return false
        if (pool === 'incorrect' && last.get(q.id)?.result !== 'incorrect') return false
        if (pool === 'bookmarked' && !isBookmarked(data.bookmarks, 'question', q.id)) return false
        if (pool === 'pyq' && !q.previousYear) return false
        return true
      }),
    [data.questions, data.bookmarks, loc, diffs, types, pool, last, idx, due, bookOrderMap, chapter?.book, chapter?.key],
  )
  const readable = useMemo(() => matching.filter((q) => {
    if (q.type !== 'book' || bookParts(q.statement).text) return true
    const info = bookOrderMap?.get(q.id)
    return !!info && !!linked?.has(`${info.subject.subjectId}-${info.book.key}`)
  }), [matching, linked, bookOrderMap])
  // A chapter, or questions you have already met, were chosen on purpose: they are asked even when only their number and page show.
  const chosen = !!chapter || pool === 'due' || pool === 'incorrect' || pool === 'bookmarked'
  const available = unread || chosen ? matching : readable

  const start = (ids: ID[]) => {
    setPaused(null)
    setSession({ ids, i: 0, results: {}, done: false })
    setAnswered(false)
    window.scrollTo({ top: 0 })
  }
  const begin = () => {
    const inBook = byBook(bookOrderMap)
    const ordered = order === 'random' ? shuffle(available) : [...available].sort((a, b) => (idx.byTopic.get(a.topicId ?? '')?.order ?? 1e9) - (idx.byTopic.get(b.topicId ?? '')?.order ?? 1e9) || inBook(a, b))
    const n = count === 'all' ? ordered.length : Math.min(Number(count), ordered.length)
    start(ordered.slice(0, n).map((q) => q.id))
  }
  // "Practise 10" beside a chapter starts at once, with what you have not done first.
  const asked = Number(params.get('start')) || 0
  const started = useRef(false)
  useEffect(() => {
    if (!asked || started.current || !bookOrderMap || !matching.length) return
    started.current = true
    const fresh = matching.filter((q) => !last.has(q.id))
    start([...fresh, ...shuffle(matching.filter((q) => last.has(q.id)))].slice(0, asked).map((q) => q.id))
  })
  const advance = () => {
    if (!session) return
    if (session.i + 1 >= session.ids.length) setSession({ ...session, done: true })
    else setSession({ ...session, i: session.i + 1 })
    setAnswered(false)
    window.scrollTo({ top: 0 })
  }

  const advanceRef = useRef(advance)
  advanceRef.current = advance

  if (!data.questions.length)
    return (
      <div>
        <PageHeader title="Question Bank" />
        <SectionTabs label="Question bank" tabs={QUESTION_TABS} />
        <EmptyState icon={<FileQuestionMark size={20} />} title="No questions to practise yet" action={<ButtonLink variant="primary" to="/questions?new=1">Add a question</ButtonLink>}>
          Practice sessions use the questions in your question bank, which is empty.
        </EmptyState>
      </div>
    )

  /* ------------------------------------------------------------- results */
  if (session?.done) {
    const vals = session.ids.map((id): AttemptResult | 'skipped' => session.results[id] ?? 'skipped')
    const correct = vals.filter((v) => v === 'correct').length
    const incorrect = vals.filter((v) => v === 'incorrect').length
    const skipped = vals.length - correct - incorrect
    const wrongIds = session.ids.filter((id) => session.results[id] === 'incorrect')
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Session results" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Score" value={`${correct} / ${vals.length}`} />
          <Stat label="Correct" value={correct} />
          <Stat label="Incorrect" value={incorrect} />
          <Stat label="Skipped" value={skipped} />
        </div>
        <ul className="card mt-6 divide-y divide-zinc-100 dark:divide-zinc-800">
          {session.ids.map((id, n) => {
            const q = data.questions.find((x) => x.id === id)
            if (!q) return null
            const r = session.results[id] ?? 'skipped'
            return (
              <li key={id}>
                <Link to={`/questions/${encodeURIComponent(id)}`} className="flex items-start gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <span className="mt-0.5">
                    {r === 'correct' ? <CircleCheck size={17} className="text-emerald-600" /> : r === 'incorrect' ? <CircleX size={17} className="text-red-600" /> : <SkipForward size={17} className="text-zinc-400" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm">
                      {n + 1}. {questionTitle(q)}
                    </span>
                    <span className="text-[12px] text-zinc-500">{r === 'correct' ? 'Correct' : r === 'incorrect' ? 'Incorrect' : 'Skipped'}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="mt-5 flex flex-wrap gap-2">
          {wrongIds.length > 0 && (
            <Button variant="primary" icon={<RotateCcw size={15} />} onClick={() => start(wrongIds)}>
              Practise the {plural(wrongIds.length, 'incorrect one')} again
            </Button>
          )}
          <Button onClick={() => setSession(null)}>New session</Button>
          <ButtonLink variant="ghost" to="/analytics">
            See progress
          </ButtonLink>
        </div>
      </div>
    )
  }

  /* ------------------------------------------------------------- session */
  if (session) {
    const q = data.questions.find((x) => x.id === session.ids[session.i])
    return (
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center gap-3">
          <span className="shrink-0 text-sm font-medium tabular-nums">
            Question {session.i + 1} of {session.ids.length}
          </span>
          <ProgressBar value={(session.i / session.ids.length) * 100} label="Session progress" />
          <Button size="sm" variant="ghost" onClick={() => setSession({ ...session, done: true })}>
            End
          </Button>
        </div>
        {q ? (
          <section className="card card-pad sm:p-6">
            <div className="mb-3 flex flex-wrap gap-1.5">
              <QuestionBadges q={q} />
            </div>
            <QuestionAttempt
              q={q}
              mode="practice"
              onResult={(r) => {
                setSession((s) => (s ? { ...s, results: { ...s.results, [q.id]: r } } : s))
                setAnswered(true)
              }}
              onJudged={() => setTimeout(advanceRef.current, 0)}
              footer={(phase) =>
                phase !== 'self-assess' && (
                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                    {answered ? (
                      <Button variant="primary" onClick={advance}>
                        {session.i + 1 >= session.ids.length ? 'See results' : 'Next question'}
                      </Button>
                    ) : (
                      <Button variant="ghost" icon={<SkipForward size={15} />} onClick={advance}>
                        Skip
                      </Button>
                    )}
                  </div>
                )
              }
            />
          </section>
        ) : (
          <EmptyState title="This question was deleted" action={<Button onClick={advance}>Continue</Button>} />
        )}
      </div>
    )
  }

  /* --------------------------------------------------------------- setup */
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Question Bank" description="Practise: answer questions from your bank one at a time. Every attempt is recorded in your progress." />
      <SectionTabs label="Question bank" tabs={QUESTION_TABS} />
      {paused && (
        <section aria-label="Unfinished session" className="card card-pad mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">You have an unfinished session</p>
            <p className="text-[13px] text-zinc-500">
              Question {paused.i + 1} of {paused.ids.length}
            </p>
          </div>
          <Button
            variant="primary"
            icon={<Play size={15} />}
            onClick={() => {
              setSession(paused)
              setPaused(null)
              setAnswered(false)
            }}
          >
            Resume
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              savePractice(null)
              setPaused(null)
            }}
          >
            Discard
          </Button>
        </section>
      )}
      <section className="card card-pad space-y-5">
        <LocationFields value={loc} onChange={setLoc} subjectRequired={false} anySubjectLabel="All subjects" />
        <fieldset>
          <legend className="label">Difficulty</legend>
          <div className="flex flex-wrap gap-2">
            {[...DIFFICULTIES, UNRATED].map((d) => (
              <label key={d} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm dark:border-zinc-700">
                <input type="checkbox" className="h-4 w-4 accent-accent-600" checked={diffs.includes(d)} onChange={() => setDiffs(toggle(diffs, d))} />
                {d === UNRATED ? UNRATED_LABEL : DIFF_LABEL[d]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Question types</legend>
          <div className="flex flex-wrap gap-2">
            {QUESTION_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm dark:border-zinc-700">
                <input type="checkbox" className="h-4 w-4 accent-accent-600" checked={types.includes(t)} onChange={() => setTypes(toggle(types, t))} />
                {TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Which questions" htmlFor="pr-pool">
            <Select id="pr-pool" value={pool} onChange={(e) => setPool(e.target.value as typeof pool)}>
              <option value="all">All</option>
              <option value="due">Due for review today</option>
              <option value="unattempted">Not attempted yet</option>
              <option value="incorrect">Last attempt incorrect</option>
              <option value="bookmarked">Bookmarked</option>
              <option value="pyq">Previous year questions</option>
            </Select>
          </Field>
          <Field label="How many" htmlFor="pr-count">
            <Select id="pr-count" value={count} onChange={(e) => setCount(e.target.value)}>
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="all">All available</option>
            </Select>
          </Field>
          <Field label="Order" htmlFor="pr-order">
            <Select id="pr-order" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
              <option value="random">Shuffled</option>
              <option value="order">Syllabus order</option>
            </Select>
          </Field>
        </div>
        {!chosen && matching.length > readable.length && (
          <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] text-zinc-200">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={unread} onChange={(e) => setUnread(e.target.checked)} />
            <span>Also ask questions from books I have open beside me<span className="block text-[12.5px] text-zinc-400">{plural(matching.length - readable.length, 'question')} will show only their number and page.</span></span>
          </label>
        )}
        <BooksToLink questions={matching} />
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <Button variant="primary" icon={<Play size={15} />} disabled={!available.length} onClick={begin}>
            Start session
          </Button>
          <span className="text-sm text-zinc-500">
            {available.length ? `${plural(available.length, 'question')} ready` : matching.length ? 'Choose a book’s PDF above, or tick the box, to practise its questions.' : 'No questions match these settings.'}
          </span>
          <ButtonLink variant="ghost" className="ml-auto" icon={<Target size={15} />} to="/questions">
            Question bank
          </ButtonLink>
        </div>
      </section>
    </div>
  )
}
