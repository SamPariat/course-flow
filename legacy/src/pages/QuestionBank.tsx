import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BookOpen, FileQuestionMark, Plus, Search, Target } from 'lucide-react'
import type { Difficulty, Question, QuestionType, SubjectId } from '../types/models'
import { useAppData } from '../store/store'
import { listSubjects } from '../data/subjects'
import { isBookmarked } from '../store/actions'
import { DIFF_LABEL, DIFFICULTIES, lastAttemptByQuestion, QUESTION_TYPES, TYPE_LABEL, UNRATED, UNRATED_LABEL } from '../lib/questions'
import { buildIndex, topicLabel } from '../lib/derive'
import { norm, plainText } from '../lib/text'
import { Button, ButtonLink } from '../components/ui/Button'
import { EmptyState, PageHeader, Segmented, Select } from '../components/ui/Primitives'
import { BankSections } from '../components/questions/BankSections'
import { QUESTION_TABS, SectionTabs } from '../components/layout/SectionTabs'
import { QuestionRow } from '../components/questions/QuestionRow'
import { QuestionFormDialog } from '../components/questions/QuestionForm'
import { BookQuestionsDialog } from '../components/questions/BookQuestionsDialog'
import { ShowMoreButton, useShowMore } from '../components/common/ShowMore'
import { useBookSeed } from '../store/seed'
import { useSearchBox } from '../lib/useSettled'
import { bookIndex, byBook, sectionId, sectionTitle, useBookOrder } from '../lib/bookQuestions'

/** Each question's searchable text, prepared once (an edit makes a new object). */
const matchText = new WeakMap<Question, string>()

/** Filters shared by the bank and practice set-up (kept in the URL). */
/** A filter that is narrowing the list is outlined, so it is easy to spot. */
const on = (value: string | null | undefined) => (value ? 'border-accent-500! bg-accent-500/15!' : '')

export const Q_FILTER_KEYS = ['q', 'subject', 'unit', 'topic', 'difficulty', 'type', 'status', 'pyq', 'bookmarked', 'section', 'own'] as const

export function filterQuestions(data: ReturnType<typeof useAppData>, p: URLSearchParams): Question[] {
  const words = norm(p.get('q') ?? '').split(' ').filter(Boolean)
  const last = lastAttemptByQuestion(data.attempts)
  const section = p.get('section')
  const idx = section ? bookIndex() : null
  return data.questions.filter((x) => {
    if (section) {
      // One book section's questions (a planned task links here); waits for the book catalogue to load.
      const info = idx?.get(x.id)
      if (!info || sectionId(info) !== section) return false
    }
    if (p.get('own') === '1' && x.type === 'book') return false
    if (p.get('subject') && x.subjectId !== p.get('subject')) return false
    if (p.get('unit') && x.unitId !== p.get('unit')) return false
    if (p.get('topic') && x.topicId !== p.get('topic')) return false
    if (p.get('difficulty') && (x.difficulty ?? UNRATED) !== p.get('difficulty')) return false
    if (p.get('type') && x.type !== p.get('type')) return false
    if (p.get('pyq') === '1' && !x.previousYear) return false
    if (p.get('bookmarked') === '1' && !isBookmarked(data.bookmarks, 'question', x.id)) return false
    const st = p.get('status')
    if (st) {
      const a = last.get(x.id)
      if (st === 'unattempted' && a) return false
      if (st === 'correct' && a?.result !== 'correct') return false
      if (st === 'incorrect' && a?.result !== 'incorrect') return false
    }
    if (words.length) {
      let hay = matchText.get(x)
      if (hay === undefined) matchText.set(x, (hay = norm(plainText(`${x.statement} ${x.source ?? ''} ${(x.options ?? []).join(' ')} ${x.previousYear?.exam ?? ''} ${x.previousYear?.year ?? ''}`))))
      if (!words.every((w) => hay.includes(w))) return false
    }
    return true
  })
}

const countQuestions = (k: number) => `${k.toLocaleString()} ${k === 1 ? 'question' : 'questions'}`

export function QuestionBank() {
  const data = useAppData()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<{ open: boolean; initial?: Partial<Question> }>({ open: false })
  const [sort, setSort] = useState<'book' | 'new' | 'old' | 'difficulty'>('book')
  const [books, setBooks] = useState(false)
  const seed = useBookSeed()

  // "?new=1" (from other pages) opens the form with the subject/topic given.
  useEffect(() => {
    if (params.get('new') !== '1') return
    const topicId = params.get('topic') ?? undefined
    const e = topicId ? buildIndex(data.syllabi).byTopic.get(topicId) : undefined
    setForm({ open: true, initial: { subjectId: (e?.subjectId ?? params.get('subject') ?? undefined) as SubjectId | undefined, unitId: e?.unit.id, topicId: e ? topicId : undefined } })
    setParams(
      (p) => {
        p.delete('new')
        if (e) p.delete('topic')
        return p
      },
      { replace: true },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v) p.set(k, v)
        else p.delete(k)
        if (k === 'subject') {
          p.delete('unit')
          p.delete('topic')
        }
        if (k === 'unit') p.delete('topic')
        return p
      },
      { replace: true },
    )

  const [search, setSearch] = useSearchBox(params.get('q') ?? '', (v) => set('q', v))

  const order = useBookOrder(data.questions.some((q) => q.type === 'book'))
  const sectionParam = params.get('section')
  const sectionInfo = sectionParam && order ? [...order.values()].find((i) => sectionId(i) === sectionParam) : undefined
  const list = useMemo(() => {
    const l = filterQuestions(data, params)
    const rank: Record<Difficulty, number> = { easy: 0, moderate: 1, difficult: 2 }
    const r = (q: Question) => (q.difficulty ? rank[q.difficulty] : 3)
    if (sort === 'book') return [...l].sort(byBook(order))
    return [...l].sort((a, b) => (sort === 'difficulty' ? r(a) - r(b) : sort === 'old' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)))
  }, [data, params, sort, order])
  const last = useMemo(() => lastAttemptByQuestion(data.attempts), [data.attempts])
  const inSyllabus = useMemo(() => {
    const own = data.questions.filter((x) => (x.type === 'book' ? order?.get(x.id)?.row[6] : true))
    return order ? { total: own.length, done: own.filter((x) => last.has(x.id)).length } : { total: 0, done: 0 }
  }, [data.questions, order, last])
  const page = useShowMore(list.length, `${params.toString()}|${sort}`)
  const subject = params.get('subject') as SubjectId | null
  const syl = subject ? data.syllabi[subject] : undefined
  const unitId = params.get('unit')
  const topicsForFilter = syl ? (unitId ? syl.units.filter((u) => u.id === unitId) : syl.units).flatMap((u) => u.topics) : []
  const anyFilter = Q_FILTER_KEYS.some((k) => params.get(k))
  // Browse by section unless the list is asked for, or a filter other than the subject is set.
  const listView = params.get('view') === 'list' || Q_FILTER_KEYS.some((k) => k !== 'subject' && params.get(k))
  const edit = (fn: (p: URLSearchParams) => void) => setParams((p) => { fn(p); return p }, { replace: false })
  const toSections = () => edit((p) => { for (const k of [...Q_FILTER_KEYS, 'view']) if (k !== 'subject') p.delete(k) })
  const practiceQuery = new URLSearchParams([...params.entries()].filter(([k]) => (Q_FILTER_KEYS as readonly string[]).includes(k))).toString()

  return (
    <div>
      <PageHeader
        title="Question Bank"
        actions={
          <>
            {data.questions.length > 0 && listView && anyFilter && (
              <ButtonLink icon={<Target size={15} />} to={`/practice${practiceQuery ? `?${practiceQuery}` : ''}`}>
                Practise {anyFilter ? 'these' : ''}
              </ButtonLink>
            )}
            <Button icon={<BookOpen size={15} />} onClick={() => setBooks(true)}>
              From your books
            </Button>
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => setForm({ open: true, initial: { subjectId: subject ?? undefined, unitId: unitId ?? undefined, topicId: params.get('topic') ?? undefined } })}>
              Add question
            </Button>
          </>
        }
      />
      <SectionTabs label="Question bank" tabs={QUESTION_TABS} />

      {seed.phase === 'done' && seed.scope === 'syllabus' && (
        <p role="status" className="mb-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-200">
          This browser could not store every question in your books, so the {seed.added.toLocaleString()} questions on syllabus sections were added. Use From your books to add whole books one at a time.
        </p>
      )}
      {seed.phase === 'failed' && (
        <p role="alert" className="mb-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-200">
          The questions from your books could not be added: {seed.error} Try From your books, choosing fewer books.
        </p>
      )}
      {!data.questions.length && seed.phase === 'running' ? (
        <EmptyState icon={<BookOpen size={20} />} title="Adding the questions from your books…">
          7,443 questions from your OS, CN, DAA, ADC and SE books are going into your bank.
        </EmptyState>
      ) : !data.questions.length ? (
        <EmptyState
          icon={<FileQuestionMark size={20} />}
          title="Your question bank is empty"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={<Plus size={15} />} onClick={() => setForm({ open: true })}>
                Add your first question
              </Button>
              <Button icon={<BookOpen size={15} />} onClick={() => setBooks(true)}>
                Add questions from your books
              </Button>
            </div>
          }
        >
          Add MCQs, numerical, conceptual, short, long and programming questions, including previous year questions, each linked to its subject, unit and topic and to where it came from. The questions printed in your books can be added again with From your books.
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
              <input className="field h-9 pl-9" placeholder="Search questions" aria-label="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Segmented
              label="How to show questions"
              value={listView ? 'list' : 'sections'}
              onChange={(v) => (v === 'list' ? set('view', 'list') : toSections())}
              options={[{ value: 'sections', label: 'By section' }, { value: 'list', label: 'All questions' }]}
            />
          </div>

          {!listView ? (
            <>
              <p className="mb-3 text-[14px] text-zinc-300">
                {inSyllabus.total > 0 ? `${inSyllabus.done.toLocaleString()} of ${countQuestions(inSyllabus.total)} in your syllabus done${data.questions.length > inSyllabus.total ? `, ${(data.questions.length - inSyllabus.total).toLocaleString()} more in your books` : ''}.` : `${countQuestions(data.questions.length)}.`}
              </p>
              <BankSections
                questions={data.questions}
                order={order}
                last={last}
                subject={subject}
                openBook={params.get('book')}
                openChapter={params.get('chapter')}
                onSubject={(s) => edit((p) => { p.set('subject', s); p.delete('book'); p.delete('chapter') })}
                onOpen={(b, c) => setParams((p) => { if (b) p.set('book', b); else p.delete('book'); if (c) p.set('chapter', c); else p.delete('chapter'); return p }, { replace: true })}
                onSection={(id) => edit((p) => p.set('section', id))}
                onOwn={(s) => edit((p) => { p.set('subject', s); p.set('own', '1') })}
              />
            </>
          ) : (
          <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Select aria-label="Subject" className={`w-auto ${on(subject)}`} value={subject ?? ''} onChange={(e) => set('subject', e.target.value)}>
              <option value="">All subjects</option>
              {listSubjects().map((s) => (
                <option key={s.id} value={s.id}>
                  {s.short}
                </option>
              ))}
            </Select>
            {syl && (
              <Select aria-label="Unit" className={`w-auto max-w-48 ${on(unitId)}`} value={unitId ?? ''} onChange={(e) => set('unit', e.target.value)}>
                <option value="">All units</option>
                {syl.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </Select>
            )}
            {syl && (
              <Select aria-label="Topic" className={`w-auto max-w-60 ${on(params.get('topic'))}`} value={params.get('topic') ?? ''} onChange={(e) => set('topic', e.target.value)}>
                <option value="">All topics</option>
                {topicsForFilter.map((t) => (
                  <option key={t.id} value={t.id}>
                    {topicLabel(t)}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Select aria-label="Difficulty" className={`w-auto ${on(params.get('difficulty'))}`} value={params.get('difficulty') ?? ''} onChange={(e) => set('difficulty', e.target.value)}>
              <option value="">Any difficulty</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {DIFF_LABEL[d]}
                </option>
              ))}
              <option value={UNRATED}>{UNRATED_LABEL}</option>
            </Select>
            <Select aria-label="Type" className={`w-auto ${on(params.get('type'))}`} value={params.get('type') ?? ''} onChange={(e) => set('type', e.target.value)}>
              <option value="">Any type</option>
              {QUESTION_TYPES.map((t: QuestionType) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
            <Select aria-label="Attempt status" className={`w-auto ${on(params.get('status'))}`} value={params.get('status') ?? ''} onChange={(e) => set('status', e.target.value)}>
              <option value="">Done or not</option>
              <option value="unattempted">Not done</option>
              <option value="correct">Last attempt correct</option>
              <option value="incorrect">Last attempt incorrect</option>
            </Select>
            <label className={`flex h-9 items-center gap-2 rounded-lg border border-zinc-300 px-3 text-sm dark:border-zinc-700 ${on(params.get('pyq'))}`}>
              <input type="checkbox" className="h-4 w-4 accent-accent-600" checked={params.get('pyq') === '1'} onChange={(e) => set('pyq', e.target.checked ? '1' : '')} />
              Previous year
            </label>
            <label className={`flex h-9 items-center gap-2 rounded-lg border border-zinc-300 px-3 text-sm dark:border-zinc-700 ${on(params.get('bookmarked'))}`}>
              <input type="checkbox" className="h-4 w-4 accent-accent-600" checked={params.get('bookmarked') === '1'} onChange={(e) => set('bookmarked', e.target.checked ? '1' : '')} />
              Bookmarked
            </label>
            <Select aria-label="Sort" className="ml-auto w-auto" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="book">As in your books</option>
              <option value="new">Newest first</option>
              <option value="old">Oldest first</option>
              <option value="difficulty">Easiest first</option>
            </Select>
          </div>

          {(sectionParam || params.get('own') === '1') && (
            <p className="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-zinc-300">
              <button type="button" className="font-medium text-accent-400 hover:underline" onClick={toSections}>
                ← Back to sections
              </button>
              <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5">
                {sectionParam ? (sectionInfo ? sectionTitle(sectionInfo) : 'One book section') : 'Your own questions'}
              </span>
              {sectionParam && <span className="text-zinc-500">in the book's order</span>}
            </p>
          )}
          <p className="mb-2 text-[13px] text-zinc-500">
            {list.length === data.questions.length ? countQuestions(list.length) : `${list.length.toLocaleString()} of ${countQuestions(data.questions.length)}`}
            {anyFilter && (
              <button type="button" className="ml-3 font-medium text-accent-600 hover:underline dark:text-accent-400" onClick={() => setParams({}, { replace: true })}>
                Clear filters
              </button>
            )}
          </p>
          {list.length ? (
            <>
              <ul className="card divide-y divide-zinc-100 p-1 dark:divide-zinc-800">
                {list.slice(0, page.shown).map((q) => (
                  <QuestionRow key={q.id} q={q} last={last.get(q.id)} />
                ))}
              </ul>
              <ShowMoreButton rest={page.rest} step={page.step} onClick={page.more} />
            </>
          ) : (
            <EmptyState title="No questions match these filters" action={<Button onClick={() => setParams({}, { replace: true })}>Clear filters</Button>} />
          )}
          </>
          )}
        </>
      )}

      <QuestionFormDialog open={form.open} onClose={() => setForm({ open: false })} initial={form.initial} />
      <BookQuestionsDialog open={books} onClose={() => setBooks(false)} />
    </div>
  )
}
