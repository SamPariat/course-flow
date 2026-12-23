import { useEffect, useMemo, useRef } from 'react'
import { ChevronDown, ChevronRight, PenLine } from 'lucide-react'
import type { Attempt, Question, SubjectId } from '../../types/models'
import { useSubjects } from '../../data/subjects'
import { chapterText, sectionId, sectionText, type BookQuestionInfo } from '../../lib/bookQuestions'
import { Link } from 'react-router-dom'
import { BookCover } from './BookCover'
import { ProgressBar } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { setQuestionsDone } from '../../store/actions'

/** A tick box for a group of questions: ticked when all are done, half-ticked when some are. One click ticks or clears them all. */
function GroupTick({ ids, tried, label, className = '' }: { ids: string[]; tried: number; label: string; className?: string }) {
  const toast = useToast()
  const ref = useRef<HTMLInputElement>(null)
  const all = ids.length > 0 && tried >= ids.length
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = tried > 0 && !all
  }, [tried, all])
  return (
    <label className={`flex shrink-0 cursor-pointer items-center self-stretch ${className}`} title={all ? 'All done. Click to mark them not done' : 'Click to mark all done'}>
      <input
        ref={ref}
        type="checkbox"
        className="h-[18px] w-[18px] cursor-pointer accent-accent-500"
        checked={all}
        aria-label={`Done: ${label}`}
        onChange={() => {
          const n = setQuestionsDone(ids, !all)
          toast(all ? `${n} ${n === 1 ? 'question' : 'questions'} marked not done` : `${n} ${n === 1 ? 'question' : 'questions'} marked done`)
        }}
      />
    </label>
  )
}

/**
 * The bank browsed by section: one subject at a time, then its books, each book's chapters and each chapter's
 * sections, in the books' reading order. Opening a section lists its questions. One book and one chapter are open at a
 * time (kept in the URL as `book` and `chapter`, so coming back from a section reopens the same place).
 */

interface SectionNode { id: string; label: string; ids: string[]; tried: number; first: number }
interface ChapterNode { key: string; label: string; sections: SectionNode[]; total: number; tried: number; first: number }
interface BookNode { id: string; title: string; short: string; chapters: ChapterNode[]; total: number; tried: number; syllabus: number; syllabusTried: number; bookIndex: number }

export function BankSections({ questions, order, last, subject, openBook, openChapter, onSubject, onOpen, onSection, onOwn }: {
  questions: Question[]
  order: Map<string, BookQuestionInfo> | null
  last: Map<string, Attempt>
  subject: SubjectId | null
  openBook: string | null
  openChapter: string | null
  onSubject: (s: SubjectId) => void
  onOpen: (book: string | null, chapter: string | null) => void
  onSection: (sectionId: string) => void
  onOwn: (s: SubjectId) => void
}) {
  const subjects = useSubjects()
  const bySubject = useMemo(() => {
    const m = new Map<SubjectId, { own: Question[]; books: Map<string, BookNode> }>()
    const ensure = (s: SubjectId) => m.get(s) ?? (m.set(s, { own: [], books: new Map() }), m.get(s)!)
    for (const q of questions) {
      const g = ensure(q.subjectId)
      const info = q.type === 'book' ? order?.get(q.id) : undefined
      if (!info) {
        if (q.type !== 'book') g.own.push(q)
        continue
      }
      const bookId = `${info.subject.subjectId}-${info.book.key}`
      let b = g.books.get(bookId)
      if (!b) g.books.set(bookId, (b = { id: bookId, title: info.book.title, short: info.book.short, chapters: [], total: 0, tried: 0, syllabus: 0, syllabusTried: 0, bookIndex: info.bookIndex }))
      const chKey = info.row[2] || '0'
      let ch = b.chapters.find((c) => c.key === chKey)
      if (!ch) b.chapters.push((ch = { key: chKey, label: chapterText(info.book, chKey), sections: [], total: 0, tried: 0, first: info.ord }))
      const sid = sectionId(info)
      let sec = ch.sections.find((x) => x.id === sid)
      if (!sec) {
        const key = info.row[3]
        ch.sections.push((sec = { id: sid, label: key ? sectionText(info.book, chKey, key) || 'Questions in this chapter' : 'End-of-chapter questions', ids: [], tried: 0, first: info.ord }))
      }
      const done = last.has(q.id) ? 1 : 0
      sec.ids.push(q.id); sec.tried += done; sec.first = Math.min(sec.first, info.ord)
      ch.total++; ch.tried += done; ch.first = Math.min(ch.first, info.ord)
      b.total++; b.tried += done
      if (info.row[6]) { b.syllabus++; b.syllabusTried += done }
    }
    for (const g of m.values())
      for (const b of g.books.values()) {
        b.chapters.sort((x, y) => x.first - y.first)
        for (const c of b.chapters) c.sections.sort((x, y) => x.first - y.first)
      }
    return m
  }, [questions, order, last])

  const withQuestions = subjects.filter((s) => bySubject.has(s.id))
  const current = subject && bySubject.has(subject) ? subject : withQuestions[0]?.id
  if (!current) return null
  const g = bySubject.get(current)!
  const books = [...g.books.values()].sort((a, b) => a.bookIndex - b.bookIndex)
  const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'question' : 'questions'}`

  return (
    <div>
      <div role="tablist" aria-label="Subject" className="mb-3 flex gap-0.5 overflow-x-auto border-b border-zinc-800">
        {withQuestions.map((s) => {
          const n = (bySubject.get(s.id)?.own.length ?? 0) + [...(bySubject.get(s.id)?.books.values() ?? [])].reduce((k, b) => k + b.total, 0)
          return (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === current} onClick={() => onSubject(s.id)}
              className={`flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium ${s.id === current ? 'border-accent-500 text-zinc-50' : 'border-transparent text-zinc-400 hover:text-zinc-100'}`}>
              {s.short}
              <span className="num rounded-full bg-zinc-800 px-1.5 text-[12px] text-zinc-400">{n.toLocaleString()}</span>
            </button>
          )
        })}
      </div>

      {!order && books.length === 0 && g.own.length === 0 && <p className="text-[13px] text-zinc-500">Loading your books…</p>}

      <div className="space-y-2">
        {g.own.length > 0 && (
          <button type="button" onClick={() => onOwn(current)} className="card flex w-full items-center gap-3 px-3 py-2.5 text-left hover:border-zinc-600">
            <PenLine size={15} className="shrink-0 text-zinc-400" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium text-zinc-100">Your own questions</span>
              <span className="text-[12px] text-zinc-500">{count(g.own.length)} you added · {g.own.filter((q) => last.has(q.id)).length} done</span>
            </span>
            <ChevronRight size={15} className="text-zinc-500" aria-hidden />
          </button>
        )}

        {books.map((b) => {
          const open = openBook === b.id
          return (
            <section key={b.id} className="card overflow-hidden" aria-labelledby={`bk-${b.id}`}>
              <h2 className="m-0">
                <button id={`bk-${b.id}`} type="button" aria-expanded={open} aria-controls={`bk-${b.id}-body`} onClick={() => onOpen(open ? null : b.id, null)}
                  className="flex w-full items-center gap-4 p-3 text-left hover:bg-white/[0.03] sm:p-4">
                  <BookCover bookId={b.id} name={b.short} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-zinc-100">{b.title}</span>
                    <span className="num mt-0.5 block text-[13px] text-zinc-400">{b.syllabus > 0 ? `${b.syllabusTried.toLocaleString()} of ${count(b.syllabus)} in your syllabus done` : 'Nothing from this book is in your syllabus'}{b.total > b.syllabus ? `, ${(b.total - b.syllabus).toLocaleString()} more in the book` : ''}</span>
                    {b.tried > 0 && <ProgressBar value={(b.tried / b.total) * 100} className="mt-2 max-w-sm" label={`${b.short}: questions done`} />}
                  </span>
                  <ChevronDown size={18} aria-hidden className={`shrink-0 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
              </h2>
              {open && (
                <ul id={`bk-${b.id}-body`} className="border-t border-zinc-800">
                  {b.chapters.map((c) => {
                    const chOpen = openChapter === c.key
                    return (
                      <li key={c.key} className="border-b border-zinc-800/70 last:border-b-0">
                        <div className="flex items-stretch hover:bg-white/[0.03]">
                          <GroupTick ids={c.sections.flatMap((x) => x.ids)} tried={c.tried} label={c.label} className="pr-1 pl-6" />
                          <h3 className="m-0 flex min-w-0 flex-1">
                          <button type="button" aria-expanded={chOpen} aria-controls={`ch-${b.id}-${c.key}`} onClick={() => onOpen(b.id, chOpen ? null : c.key)}
                            className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pr-3 pl-1.5 text-left">
                            {chOpen ? <ChevronDown size={14} className="shrink-0 text-zinc-500" aria-hidden /> : <ChevronRight size={14} className="shrink-0 text-zinc-500" aria-hidden />}
                            <span className="min-w-0 flex-1 text-[13px] text-zinc-200">{c.label}</span>
                            {c.tried > 0 && <span className="hidden w-24 shrink-0 sm:block"><ProgressBar value={(c.tried / c.total) * 100} label={`${c.label}: questions done`} /></span>}
                            <span className="num shrink-0 text-[12.5px] text-zinc-400">{c.tried ? `${c.tried} of ${c.total}` : c.total}</span>
                          </button>
                        </h3>
                          <Link to={`/practice?subject=${current}&book=${encodeURIComponent(b.id)}&chapter=${encodeURIComponent(c.key)}&start=10`} aria-label={`Practise 10 from ${c.label}`} className="flex shrink-0 items-center px-3 text-[12.5px] whitespace-nowrap text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-zinc-50 max-sm:min-w-11">Practise 10</Link>
                        </div>
                        {chOpen && (
                          <ul id={`ch-${b.id}-${c.key}`} className="pb-1.5">
                            {c.sections.map((sec) => (
                              <li key={sec.id} className="flex items-stretch hover:bg-accent-600/10">
                                <GroupTick ids={sec.ids} tried={sec.tried} label={sec.label} className="pr-1 pl-14" />
                                <button type="button" onClick={() => onSection(sec.id)}
                                  className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-3 pl-1.5 text-left focus-visible:bg-accent-600/10">
                                  <span className={`min-w-0 flex-1 text-[13px] ${sec.tried >= sec.ids.length ? 'text-zinc-500' : 'text-zinc-300'}`}>{sec.label}</span>
                                  <span className="num shrink-0 text-[12px] text-zinc-500">
                                    {sec.tried >= sec.ids.length ? `All ${sec.ids.length} done` : `${count(sec.ids.length)}${sec.tried ? ` · ${sec.tried} done` : ''}`}
                                  </span>
                                  <ChevronRight size={13} className="shrink-0 text-zinc-600" aria-hidden />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
