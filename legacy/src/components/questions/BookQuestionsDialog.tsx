import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CircleCheck, Trash2 } from 'lucide-react'
import type { SubjectId } from '../../types/models'
import { getState, useSlice } from '../../store/store'
import { listSubjects } from '../../data/subjects'
import { addQuestions, deleteQuestions } from '../../store/actions'
import { nowIso } from '../../lib/dates'
import { bookParts, bookIdPrefix, loadBookCatalog, rowsInScope, toQuestion, type BookCatalog, type BookScope, bookQuestionId } from '../../lib/bookQuestions'
import { Dialog, useConfirm, useOnOpen } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { useLinkedBookIds } from '../../lib/bookFiles'
import { LinkBookPdf } from './BookPdf'

type Choice = Record<string, BookScope>
const ck = (subjectId: SubjectId, book: string) => `${subjectId}:${book}`
const n = (x: number) => x.toLocaleString()

/**
 * Adds the questions printed in the owner's books to the question bank, book by book: the syllabus sections
 * only, or the whole book. Each question is a reference (number, section, PDF page); its text stays in the book.
 */
export function BookQuestionsDialog({ open, onClose, subjectId }: { open: boolean; onClose: () => void; subjectId?: SubjectId }) {
  const toast = useToast()
  const confirm = useConfirm()
  const questions = useSlice('questions')
  const syllabi = useSlice('syllabi')
  const [cat, setCat] = useState<BookCatalog | null>(null)
  const [failed, setFailed] = useState(false)
  const [choice, setChoice] = useState<Choice>({})
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const linkedIds = useLinkedBookIds()

  useEffect(() => {
    if (!open || cat) return
    loadBookCatalog().then(setCat, () => setFailed(true))
  }, [open, cat])

  useOnOpen(open, () => {
    setError(undefined)
    setFailed(false)
    setChoice({})
  })

  const owned = useMemo(() => new Set(listSubjects().map((s) => s.id)), [])
  const subjects = useMemo(() => (cat?.subjects ?? []).filter((s) => owned.has(s.subjectId) && (!subjectId || s.subjectId === subjectId)), [cat, owned, subjectId])
  const noBooks = listSubjects().filter((s) => !cat?.subjects.some((c) => c.subjectId === s.id) && (!subjectId || s.id === subjectId))

  // How many of each book's questions are already in the bank.
  const added = useMemo(() => {
    const m = new Map<string, number>()
    for (const q of questions) {
      const x = /^bk-([a-z0-9]+)-([A-Z])-/.exec(q.id)
      if (x) m.set(`${x[1]}:${x[2]}`, (m.get(`${x[1]}:${x[2]}`) ?? 0) + 1)
    }
    return m
  }, [questions])
  const have = useMemo(() => new Set(questions.map((q) => q.id)), [questions])

  const scopeOf = (sid: SubjectId, book: string): BookScope => choice[ck(sid, book)] ?? 'all'
  const plan = useMemo(() => {
    let total = 0
    const per = new Map<string, number>()
    for (const s of subjects)
      for (const b of s.books) {
        const fresh = rowsInScope(b, scopeOf(s.subjectId, b.key)).filter((r) => !have.has(bookQuestionId(s.subjectId, b.key, r[0]))).length
        per.set(ck(s.subjectId, b.key), fresh)
        total += fresh
      }
    return { total, per }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, choice, have])

  const setAll = (scope: BookScope) => {
    const next: Choice = {}
    for (const s of subjects) for (const b of s.books) next[ck(s.subjectId, b.key)] = scope
    setChoice(next)
  }

  const add = () => {
    if (!plan.total) return
    setBusy(true)
    setError(undefined)
    const now = nowIso()
    const data = getState()
    const list = subjects.flatMap((s) => s.books.flatMap((b) => rowsInScope(b, scopeOf(s.subjectId, b.key)).map((r) => toQuestion(s, b, r, data, now))))
    const res = addQuestions(list)
    setBusy(false)
    if ('error' in res) {
      setError(`Nothing was added: this browser could not store that many questions (${res.error}). Choose the syllabus only, or fewer books.`)
      return
    }
    toast(`Added ${n(res.added)} questions from your books`)
    onClose()
  }

  const remove = async (sid: SubjectId, bookKey: string, short: string) => {
    const prefix = bookIdPrefix(sid, bookKey)
    const ids = getState().questions.filter((q) => q.id.startsWith(prefix)).map((q) => q.id)
    if (!ids.length) return
    const typed = getState().questions.filter((q) => q.id.startsWith(prefix) && (bookParts(q.statement).text || q.answer)).length
    const ok = await confirm({
      title: `Remove ${short} questions?`,
      message: `The ${n(ids.length)} questions added from ${short} are deleted from your bank, with their attempts and bookmarks. You can add them again here${typed ? `, but the ${n(typed)} you typed in yourself will lose your text and answers` : ''}.`,
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    toast(`Removed ${n(deleteQuestions(ids))} questions`)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Questions from your books"
      description="Every question printed in the books you shared is in your bank, by its number, section and PDF page. Link each book's PDF once and its questions open at their page, outlined. The PDFs stay on this device."
      footer={
        <>
          {error ? (
            <p role="alert" className="mr-auto max-w-md text-[12.5px] text-red-400">
              {error}
            </p>
          ) : (
            <p className="mr-auto text-[12.5px] text-zinc-400" aria-live="polite">
              {cat ? (plan.total ? `${n(plan.total)} new questions selected` : 'Nothing new selected') : ''}
            </p>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={add} disabled={!plan.total || busy}>
            {plan.total ? `Add ${n(plan.total)} questions` : 'Add questions'}
          </Button>
        </>
      }
    >
      {!cat ? (
        <p className="py-6 text-center text-[13px] text-zinc-400">{failed ? 'The book list could not be loaded. Check your connection and open this again.' : 'Loading your books…'}</p>
      ) : (
        <div className="space-y-5">
          {subjects.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-zinc-400">
              <span>Set every book to</span>
              <Button size="sm" variant="ghost" onClick={() => setAll('syllabus')}>
                Syllabus
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAll('all')}>
                Whole book
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAll('none')}>
                Skip
              </Button>
            </div>
          )}
          {subjects.map((s) => {
            const linked = syllabi[s.subjectId]?.units.some((u) => u.id.startsWith(`${s.docId}-u`))
            const view = listSubjects().find((x) => x.id === s.subjectId)
            return (
              <section key={s.subjectId} aria-labelledby={`bq-${s.subjectId}`}>
                <h3 id={`bq-${s.subjectId}`} className="mb-1 flex items-center gap-2 text-[13.5px] font-semibold text-zinc-100">
                  {view?.name ?? s.subjectId.toUpperCase()}
                </h3>
                <p className="mb-2 text-[12px] text-zinc-500">
                  {linked
                    ? '“Syllabus” takes the questions on the sections your read-and-try plan maps to the syllabus; each is linked to its unit.'
                    : 'Your syllabus for this subject is not the one the plans used, so these questions are not linked to units.'}
                </p>
                <ul className="divide-y divide-zinc-800 rounded-md border border-zinc-800">
                  {s.books.map((b) => {
                    const key = ck(s.subjectId, b.key)
                    const inSyl = b.questions.filter((r) => r[6] === 1).length
                    const already = added.get(key) ?? 0
                    return (
                      <li key={b.key} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-zinc-100">
                            <BookOpen size={14} className="shrink-0 text-zinc-500" aria-hidden />
                            {b.short}
                          </div>
                          <div className="truncate text-[12px] text-zinc-400" title={b.title}>
                            {b.title}
                          </div>
                          <div className="mt-0.5 text-[12px] text-zinc-500">
                            {n(inSyl)} on syllabus sections · {n(b.questions.length)} in the book
                            {already > 0 && <> · {n(already)} already in your bank</>}
                          </div>
                          <div className="mt-1 text-[12px]">
                            {linkedIds?.has(`${s.subjectId}-${b.key}`) ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400">
                                <CircleCheck size={13} aria-hidden /> PDF on this device: questions open at their page
                              </span>
                            ) : (
                              <LinkBookPdf bookId={`${s.subjectId}-${b.key}`} book={b} size="sm" label="Link your PDF to read the questions here" />
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Segmented
                            label={`${b.short}: which questions`}
                            value={scopeOf(s.subjectId, b.key)}
                            onChange={(v) => setChoice((c) => ({ ...c, [key]: v }))}
                            options={[
                              { value: 'none', label: 'Skip' },
                              { value: 'syllabus', label: 'Syllabus' },
                              { value: 'all', label: 'Whole book' },
                            ]}
                          />
                          {already > 0 && (
                            <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => void remove(s.subjectId, b.key, b.short)}>
                              Remove
                            </Button>
                          )}
                        </div>
                        <span className="sr-only">{n(plan.per.get(key) ?? 0)} new questions selected from this book</span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
          {noBooks.length > 0 && (
            <p className="text-[12.5px] text-zinc-500">
              {noBooks.map((s) => s.name).join(', ')}: no books shared yet, so there are no questions to add.
            </p>
          )}
        </div>
      )}
    </Dialog>
  )
}
