import { useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Question } from '../../types/models'
import { chapterText, sectionId, sectionText, useBookOrder } from '../../lib/bookQuestions'
import { Button } from '../ui/Button'

/** The questions of one book in your bank, in the book's reading order, with their sections. */
export function useBookSequence(q: Question | undefined, questions: Question[]) {
  const order = useBookOrder(q?.type === 'book')
  return useMemo(() => {
    const me = q?.type === 'book' ? order?.get(q.id) : undefined
    if (!order || !me || !q) return null
    const list = questions
      .filter((x) => x.type === 'book' && x.subjectId === q.subjectId)
      .map((x) => ({ id: x.id, info: order.get(x.id)! }))
      .filter((x) => x.info && x.info.book === me.book)
      .sort((a, b) => a.info.ord - b.info.ord)
    const sections: { id: string; label: string; first: string; count: number }[] = []
    for (const x of list) {
      const sid = sectionId(x.info)
      const last = sections[sections.length - 1]
      if (last?.id === sid) last.count++
      else {
        const [, , ch, sec] = x.info.row
        sections.push({ id: sid, label: sec ? sectionText(x.info.book, ch, sec) || chapterText(x.info.book, ch) : `${chapterText(x.info.book, ch)}, end of chapter`, first: x.id, count: 1 })
      }
    }
    const pos = list.findIndex((x) => x.id === q.id)
    return { book: me.book, bookId: `${me.subject.subjectId}-${me.book.key}`, chapter: me.row[2], list, sections, pos, section: sectionId(me) }
  }, [order, q?.id, q?.type, q?.subjectId, questions])
}

/**
 * Moving through a book's questions from a question's page: previous and next question (the PDF page follows the
 * question), and a list of the book's sections to jump to. ← and → keys move too.
 */
export function BookQuestionNav({ q, questions }: { q: Question; questions: Question[] }) {
  const seq = useBookSequence(q, questions)
  const navigate = useNavigate()
  const go = (id: string | undefined) => id && navigate(`/questions/${encodeURIComponent(id)}`, { replace: true })
  const prev = seq && seq.pos > 0 ? seq.list[seq.pos - 1].id : undefined
  const next = seq && seq.pos < seq.list.length - 1 ? seq.list[seq.pos + 1].id : undefined

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) || document.querySelector('dialog[open]')) return
      if (e.key === 'ArrowLeft' && prev) { e.preventDefault(); go(prev) }
      if (e.key === 'ArrowRight' && next) { e.preventDefault(); go(next) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!seq) return null
  return (
    <nav aria-label="Questions in this book" className="mb-3 rounded-md border border-zinc-800 bg-zinc-950/50 px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<ChevronLeft size={14} />} disabled={!prev} onClick={() => go(prev)} aria-keyshortcuts="ArrowLeft">Previous</Button>
        <span className="num min-w-0 flex-1 text-center text-[12.5px] text-zinc-400">
          Question {seq.pos + 1} of {seq.list.length} in {seq.book.short}
        </span>
        <Button size="sm" disabled={!next} onClick={() => go(next)} aria-keyshortcuts="ArrowRight">
          Next <ChevronRight size={14} aria-hidden />
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-[12.5px] text-zinc-400">
          <span className="shrink-0">Section</span>
          <select className="field h-8 min-w-0 flex-1 py-0 text-[13px]" value={seq.section} onChange={(e) => go(seq.sections.find((s) => s.id === e.target.value)?.first)} aria-label="Go to section">
            {seq.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} ({s.count})
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1.5 text-[12px] text-zinc-500">Use the ← and → keys to move between questions.</p>
    </nav>
  )
}

/** Breadcrumb links back to this question's book and chapter in the bank's sections. */
export function BookCrumb({ q, questions }: { q: Question; questions: Question[] }) {
  const seq = useBookSequence(q, questions)
  if (!seq) return null
  const base = `/questions?subject=${q.subjectId}&book=${encodeURIComponent(seq.bookId)}`
  return (
    <>
      <span aria-hidden>/</span>
      <Link to={base} className="hover:underline">{seq.book.short}</Link>
      <span aria-hidden>/</span>
      <Link to={`${base}&chapter=${encodeURIComponent(seq.chapter)}`} className="hover:underline">{chapterText(seq.book, seq.chapter).replace(/:.*/, '')}</Link>
    </>
  )
}
