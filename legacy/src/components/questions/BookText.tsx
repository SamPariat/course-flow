import { useEffect, useId, useState } from 'react'
import { PencilLine } from 'lucide-react'
import type { Question } from '../../types/models'
import { bookParts, booksToLink, useBookOrder } from '../../lib/bookQuestions'
import { useLinkedBookIds } from '../../lib/bookFiles'
import { saveBookText } from '../../store/actions'
import { plural } from '../../lib/text'
import { Button } from '../ui/Button'
import { LinkBookPdf } from './BookPdf'

/** Type a book question in from your own copy, with your answer, so it can be read and practised anywhere. */
export function BookTextEditor({ q }: { q: Question }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState('')
  const typed = !!(bookParts(q.statement).text || q.answer)

  useEffect(() => setOpen(false), [q.id])

  if (!open)
    return (
      <Button
        size="sm"
        variant="ghost"
        className="mt-2"
        icon={<PencilLine size={13} />}
        onClick={() => {
          setText(bookParts(q.statement).text)
          setAnswer(q.answer ?? '')
          setOpen(true)
        }}
      >
        {typed ? 'Edit your copy' : 'Type this question in'}
      </Button>
    )

  return (
    <form
      className="mt-3 space-y-3 rounded-md border border-zinc-800 bg-zinc-950/50 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault()
        saveBookText(q.id, { text, answer })
        setOpen(false)
      }}
    >
      <div>
        <label htmlFor={`${id}-q`} className="label">
          The question, as printed in your book
        </label>
        <textarea id={`${id}-q`} className="field" rows={4} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
      </div>
      <div>
        <label htmlFor={`${id}-a`} className="label">
          Your answer (optional)
        </label>
        <textarea id={`${id}-a`} className="field" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        <p className="mt-1 text-[12px] text-zinc-500">Kept with your account only. The answer stays hidden until you have tried the question.</p>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary">
          Save
        </Button>
        <Button size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/** Before practising: the books whose PDF is not on this device, so their questions would show only a number and page. */
export function BooksToLink({ questions }: { questions: Question[] }) {
  const order = useBookOrder(questions.some((q) => q.type === 'book'))
  const linked = useLinkedBookIds()
  const [all, setAll] = useState(false)
  if (!order || !linked) return null
  const need = booksToLink(questions, linked)
  if (!need.length) return null
  const total = need.reduce((n, x) => n + x.count, 0)
  const info = [...order.values()]
  const shown = all ? need : need.slice(0, 3)
  return (
    <section aria-label="Books to link" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-3 text-[13px]">
      <p className="text-zinc-100">
        {plural(total, 'question')} here will show only a number and page on this device. Choose your PDFs to read them in the app; the files stay on this device.
      </p>
      <ul className="mt-2 space-y-2">
        {shown.map(({ bookId, count }) => {
          const book = info.find((i) => `${i.subject.subjectId}-${i.book.key}` === bookId)?.book
          if (!book) return null
          return (
            <li key={bookId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <LinkBookPdf bookId={bookId} book={book} size="sm" />
              <span className="text-zinc-400">{plural(count, 'question')}</span>
            </li>
          )
        })}
      </ul>
      {need.length > shown.length && (
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll(true)}>
          Show all {need.length} books
        </Button>
      )}
    </section>
  )
}
