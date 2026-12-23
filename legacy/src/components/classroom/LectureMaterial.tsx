/** Beside a lecture: what the study plan assigns with it, and the catalogue questions those problem numbers point to. */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '../ui/Toast'
import { useAppData, useSlice } from '../../store/store'
import { bookQuestionId, loadBookCatalog, type BookCatalog } from '../../lib/bookQuestions'
import { assignedQuestions, type Assigned } from '../../lib/lectureMaterial'
import { lastAttemptByQuestion } from '../../lib/questions'
import type { PlaylistVideo, SubjectId } from '../../types/models'

type Section = { id: string; subjectId: string; title: string; label: string; read: string; examples: string; problems: string; ids?: string[]; book?: string; done?: boolean }

const FIRST = 6

function useSections(resId: string, video: PlaylistVideo): Section[] {
  const plan = useSlice('coursePlan')
  const [found, setFound] = useState<Section[]>([])
  useEffect(() => {
    let alive = true
    // the planner is large, so it is loaded only when a lecture is open
    import('../../courseplanner/CourseFlow')
      .then((m) => { if (alive) setFound(m.lectureMaterial(resId, video) as Section[]) })
      .catch(() => { if (alive) setFound([]) })
    return () => { alive = false }
  }, [resId, video.id, video.url, plan])
  return found
}

export function LectureMaterial({ resId, video }: { resId: string; video: PlaylistVideo }) {
  const data = useAppData()
  const sections = useSections(resId, video)
  const [catalog, setCatalog] = useState<BookCatalog | null>(null)
  const [all, setAll] = useState(false)
  const toast = useToast()
  const tick = async (s: Section, done: boolean) => {
    const { saveHomework } = await import('../../courseplanner/CourseFlow')
    const undo = saveHomework(resId, s.id, done)
    toast(done ? 'Homework done here, in Course Planner and in your question bank' : 'Homework is open again', done ? 'success' : 'info', { label: 'Undo', run: undo })
  }
  useEffect(() => { if (sections.length && !catalog) loadBookCatalog().then(setCatalog).catch(() => {}) }, [sections.length, catalog])
  if (!sections.length) return <p className="px-1 text-[13px] text-zinc-500">The study plan sets no reading or problems for this lecture.</p>

  const subject = catalog?.subjects.find((s) => s.subjectId === sections[0].subjectId)
  const inBank = new Set(data.questions.map((q) => q.id))
  const tried = lastAttemptByQuestion(data.attempts)
  const seen = new Set<string>()
  const mismatched = new Set<string>()
  const questions = sections.flatMap((s) => {
    const from: Assigned = s.ids ? { ids: s.ids, book: s.book! } : { problems: s.problems, read: s.read }
    const res = assignedQuestions(subject, from)
    res.mismatched.forEach((m) => mismatched.add(m))
    return res.matched
      .map(({ book, row }) => ({ id: bookQuestionId(subject!.subjectId as SubjectId, book.key, row[0]), label: row[1], book: book.short, page: row[4] }))
      .filter((q) => !seen.has(q.id) && seen.add(q.id))
  })
  const shown = all ? questions : questions.slice(0, FIRST)

  return (
    <section aria-label="For this lecture" className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
      <h2 className="text-[14px] font-semibold text-zinc-100">For this lecture</h2>
      {sections.map((s) => (
        <div key={s.id} className="space-y-1 text-[12.5px]">
          <label className="flex min-h-9 cursor-pointer items-start gap-2.5 max-md:min-h-11">
          <input type="checkbox" checked={!!s.done} onChange={(e) => void tick(s, e.target.checked)} aria-label={`${s.title}: homework done`} className="mt-1 h-4 w-4 shrink-0" />
          <h3 className={`text-[14px] font-medium break-words ${s.done ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>{s.label && !s.title.startsWith(s.label) ? `${s.label}: ` : ''}{s.title}</h3>
          </label>
          {s.read && <p className="break-words text-zinc-400"><span className="text-zinc-500">Read </span>{s.read}</p>}
          {s.examples && <p className="break-words text-zinc-400"><span className="text-zinc-500">Worked examples </span>{s.examples}</p>}
          {s.problems && <p className="break-words text-zinc-400"><span className="text-zinc-500">Problems </span>{s.problems}</p>}
        </div>
      ))}
      {questions.length > 0 && (
        <div>
          <h3 className="text-[12.5px] font-medium text-zinc-200">Assigned questions ({questions.length})</h3>
          <ul className="mt-1 space-y-1">
            {shown.map((q) => (
              <li key={q.id} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                {inBank.has(q.id)
                  ? <Link to={`/questions/${encodeURIComponent(q.id)}`} className={`min-w-0 break-words hover:underline ${tried.has(q.id) ? 'text-zinc-500 line-through' : 'text-accent-300'}`}>{q.label}{tried.has(q.id) && <span className="sr-only"> (done)</span>}</Link>
                  : <span className="min-w-0 break-words text-zinc-300">{q.label}</span>}
                <span className="shrink-0 text-zinc-500">{q.page ? `PDF page ${q.page}` : q.book}</span>
              </li>
            ))}
          </ul>
          {questions.length > FIRST && <button type="button" className="mt-1.5 text-[12.5px] text-accent-300 hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${questions.length} questions`}</button>}
          {questions.some((q) => !inBank.has(q.id)) && <p className="mt-1.5 text-[12px] text-zinc-500">Add this book’s questions in the <Link to={`/questions?subject=${sections[0].subjectId}`} className="text-accent-300 hover:underline">Question Bank</Link> to answer and track them.</p>}
        </div>
      )}
      {[...mismatched].map((m) => <p key={m} className="text-[12px] text-zinc-500">Questions are not matched for {m}.</p>)}
    </section>
  )
}
