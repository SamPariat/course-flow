import { useEffect, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { findBookRef, parseBookQuestionId, type BookRef } from '../../lib/bookQuestions'
import { useLinkedBook } from '../../lib/bookFiles'
import { BookPageView, LinkBookPdf } from './BookPdf'

/** Where a question from a book is printed, and (once the owner's PDF is linked on this device) the page itself. */
export function BookRefNote({ id }: { id: string }) {
  const [ref, setRef] = useState<BookRef | null | undefined>(undefined)
  const parsed = parseBookQuestionId(id)
  const bookId = parsed ? `${parsed.subjectId}-${parsed.bookKey}` : undefined
  const linked = useLinkedBook(bookId)
  useEffect(() => {
    let live = true
    findBookRef(id).then(
      (r) => live && setRef(r ?? null),
      () => live && setRef(null),
    )
    return () => {
      live = false
    }
  }, [id])
  if (ref === undefined) return null
  if (!ref || !bookId)
    return (
      <div className="mt-3 rounded-md border border-zinc-800 bg-zinc-950/50 px-3 py-2.5 text-[13px] text-zinc-300">
        This question is printed in one of your books; its number and page are in the line above.
      </div>
    )
  const [, label, , , page, , , box, note] = ref.row
  // Once the PDF is linked, the page itself shows where the question is; the line above already names book and page.
  if (page && linked)
    return (
      <div className="mt-3">
        {note && <p className="mb-1 text-[12.5px] text-amber-300">{note}</p>}
        <BookPageView bookId={bookId} book={ref.book} page={page} box={box} linked={linked} label={label} />
      </div>
    )
  return (
    <div className="mt-3">
      <div className="flex gap-2.5 rounded-md border border-zinc-800 bg-zinc-950/50 px-3 py-2.5 text-[13px] text-zinc-300">
        <BookOpen size={15} className="mt-0.5 shrink-0 text-zinc-500" aria-hidden />
        <div className="min-w-0 flex-1">
          <p>
            Printed in <cite className="font-medium text-zinc-100 not-italic">{ref.book.title}</cite>
            {page ? <>, on page {page} of your PDF</> : null}.
          </p>
          <p className="mt-0.5 text-zinc-400">
            {ref.chapter}
            {ref.section && !ref.section.startsWith('Chapter') ? <> · {ref.section}</> : null}
          </p>
          {note && <p className="mt-1 text-[12.5px] text-amber-300">{note}</p>}
          {page && linked === null && (
            <div className="mt-2.5 border-t border-zinc-800 pt-2.5">
              <p className="mb-2 text-[12.5px] text-zinc-400">
                To read the question here, choose your copy of this book once: <span className="text-zinc-300">{ref.book.file}</span>. It stays on this device and is
                never uploaded; every {ref.book.short} question then opens at its page.
              </p>
              <LinkBookPdf bookId={bookId} book={ref.book} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
