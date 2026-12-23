import { useEffect, useState } from 'react'
import type { AppData, Question, SubjectId } from '../types/models'

/**
 * Questions printed in the owner's books, added to the question bank as references: book, number, chapter,
 * section and PDF page. The question text itself stays in the book (it is the publisher's), so each one is
 * opened in the owner's own PDF. Data: src/data/bookQuestions.json, built by scripts/extract-book-questions.py
 * from the read-and-try plans, which assigned every question to the section it practises and every section
 * to the syllabus.
 */

/** Where the question sits on its page, as fractions of the page: [x0, y0, x1, y1]. Position only, never text. */
export type PageBox = [number, number, number, number]

/** [id in the book, label, chapter, section key, PDF page, syllabus unit (1-5, 0 = none), in syllabus (1/0), box | null, note?] */
export type BookQuestionRow = [string, string, string, string, number | null, number, number, PageBox | null, string?]

export interface CatalogBook {
  key: string
  short: string
  title: string
  file: string
  /** Page count of the owner's PDF (a linked file must match, so the page numbers are right). */
  pages: number
  /** Each question's place (same index as `questions`) when the book is read section by section. */
  ord: number[]
  chapters: Record<string, string>
  sections: Record<string, string>
  questions: BookQuestionRow[]
}

export interface CatalogSubject {
  subjectId: SubjectId
  /** The received syllabus whose units the questions are linked to. */
  docId: string
  books: CatalogBook[]
}

export interface BookCatalog {
  note: string
  subjects: CatalogSubject[]
}

let cache: Promise<BookCatalog> | null = null
let loaded: BookCatalog | null = null
let index: Map<string, BookQuestionInfo> | null = null
const readyHooks = new Set<() => void>()

/** Called when the catalogue has loaded (the store uses it to redraw pages that plan with book questions). */
export function onBookCatalogLoaded(fn: () => void): void {
  readyHooks.add(fn)
}

function keep(c: BookCatalog): BookCatalog {
  if (loaded !== c) {
    loaded = c
    index = null
    readyHooks.forEach((f) => f())
  }
  return c
}

/** Loaded on demand (about 100 KB compressed): when book questions are added, shown, ordered or planned. */
export function loadBookCatalog(): Promise<BookCatalog> {
  if (!cache) {
    // As text, parsed here: keeps the type checker off a large literal and the data out of the main bundle.
    cache = import('../data/bookQuestions.json?raw').then((m) => keep(JSON.parse(m.default) as BookCatalog))
    cache.catch(() => {
      cache = null
    })
  }
  return cache
}

/** Tests (and anything without a bundler) hand the catalogue over directly. */
export function primeBookCatalog(c: BookCatalog): void {
  cache = Promise.resolve(keep(c))
}

/** The catalogue if it has loaded already, else null (synchronous, for the workload). */
export function loadedBookCatalog(): BookCatalog | null {
  return loaded
}

/** One book question's place: its subject, book, row and reading order. */
export interface BookQuestionInfo {
  subject: CatalogSubject
  book: CatalogBook
  bookIndex: number
  row: BookQuestionRow
  /** Place in the book when it is read section by section. */
  ord: number
  /** Subject, then book, then reading order: one number to sort by. */
  rank: number
}

/** Book-question id -> where it is, once the catalogue has loaded. */
export function bookIndex(): Map<string, BookQuestionInfo> | null {
  if (!loaded) return null
  if (index) return index
  const m = new Map<string, BookQuestionInfo>()
  loaded.subjects.forEach((subject, si) =>
    subject.books.forEach((book, bi) =>
      book.questions.forEach((row, i) => {
        const ord = book.ord?.[i] ?? i
        m.set(bookQuestionId(subject.subjectId, book.key, row[0]), { subject, book, bookIndex: bi, row, ord, rank: si * 1e7 + bi * 1e5 + ord })
      }),
    ),
  )
  return (index = m)
}

/** A book section's questions as one unit of work: "<subject>-<book>:<section>" (chapter-level questions: "ch<n>"). */
export function sectionId(info: Pick<BookQuestionInfo, 'subject' | 'book' | 'row'>): string {
  return `${info.subject.subjectId}-${info.book.key}:${info.row[3] || `ch${info.row[2]}`}`
}

/** The heading for a book section's questions: "Silberschatz 10e · §5.3 Scheduling Algorithms". */
export function sectionTitle(info: Pick<BookQuestionInfo, 'book' | 'row'>): string {
  const [, , chapter, sec] = info.row
  return `${info.book.short} · ${sec ? sectionText(info.book, chapter, sec) || chapterText(info.book, chapter) : `${chapterText(info.book, chapter)}, end of chapter`}`
}

export type BookScope = 'none' | 'syllabus' | 'all'

const PREFIX = 'bk-'

export function bookQuestionId(subjectId: SubjectId, bookKey: string, qid: string): string {
  return `${PREFIX}${subjectId}-${bookKey}-${qid}`
}

export function bookIdPrefix(subjectId: SubjectId, bookKey: string): string {
  return `${PREFIX}${subjectId}-${bookKey}-`
}

/** The book and question a book-question id points to, or undefined for any other question. */
export function parseBookQuestionId(id: string): { subjectId: SubjectId; bookKey: string; qid: string } | undefined {
  const m = /^bk-([a-z0-9]+)-([A-Z])-(.+)$/.exec(id)
  return m ? { subjectId: m[1] as SubjectId, bookKey: m[2], qid: m[3] } : undefined
}

/** "§5.3 Scheduling Algorithms", "Appendix 1A: …", or "Chapter 1: Opening pages" for unnumbered parts. */
export function sectionText(book: CatalogBook, chapter: string, key: string): string {
  if (!key) return ''
  const title = book.sections[key] ?? ''
  if (key.startsWith('App ')) return `Appendix ${key.slice(4)}${title ? `: ${title}` : ''}`
  if (/^(\d+(\.\d+)+|\d+-\d+|[A-Z][.-]\d+)$/.test(key) && !/[.-]0$/.test(key)) return `§${key}${title ? ` ${title}` : ''}`
  return title ? `Chapter ${chapter}: ${title}` : ''
}

export function chapterText(book: CatalogBook, chapter: string): string {
  const t = book.chapters[chapter]
  const name = /^[A-Z]$/.test(chapter) ? `Appendix ${chapter}` : `Chapter ${chapter}`
  return t ? `${name}: ${t}` : name
}

export function rowsInScope(book: CatalogBook, scope: BookScope): BookQuestionRow[] {
  if (scope === 'none') return []
  return scope === 'all' ? book.questions : book.questions.filter((r) => r[6] === 1)
}

/** The question record for one row. Units link only when the subject's syllabus is the one the plans used. */
export function toQuestion(subject: CatalogSubject, book: CatalogBook, row: BookQuestionRow, data: Pick<AppData, 'syllabi'>, now: string): Question {
  const [qid, label, chapter, sec, page, unit] = row
  const where = sectionText(book, chapter, sec) || chapterText(book, chapter)
  const unitId = unit ? `${subject.docId}-u${unit}` : undefined
  const syl = data.syllabi[subject.subjectId]
  return {
    id: bookQuestionId(subject.subjectId, book.key, qid),
    subjectId: subject.subjectId,
    unitId: unitId && syl?.units.some((u) => u.id === unitId) ? unitId : undefined,
    type: 'book',
    statement: `${book.short} — ${label} · ${where}${page ? ` · PDF page ${page}` : ''}`,
    source: book.title,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * A book question as added is one reference line. What you type in from your own copy is kept under it in the
 * same field, so it syncs, is searched and is backed up like any other question, with nothing new to store.
 */
export function bookParts(statement: string): { ref: string; text: string } {
  const cut = statement.indexOf('\n\n')
  return cut < 0 ? { ref: statement, text: '' } : { ref: statement.slice(0, cut), text: statement.slice(cut + 2) }
}

export function withBookText(statement: string, text: string): string {
  const { ref } = bookParts(statement)
  return text.trim() ? `${ref}\n\n${text.trim()}` : ref
}

/** Books whose PDF must be linked on this device before some of these questions can be read. */
export function booksToLink(questions: Pick<Question, 'id' | 'type' | 'statement'>[], linked: ReadonlySet<string>): { bookId: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const q of questions) {
    if (q.type !== 'book' || bookParts(q.statement).text) continue
    const p = parseBookQuestionId(q.id)
    const bookId = p && `${p.subjectId}-${p.bookKey}`
    if (bookId && !linked.has(bookId)) counts.set(bookId, (counts.get(bookId) ?? 0) + 1)
  }
  return [...counts].map(([bookId, count]) => ({ bookId, count })).sort((a, b) => b.count - a.count)
}

/** For a question from a book: where to find it, from the catalogue. */
export interface BookRef {
  book: CatalogBook
  row: BookQuestionRow
  chapter: string
  section: string
}

export async function findBookRef(id: string): Promise<BookRef | undefined> {
  const p = parseBookQuestionId(id)
  if (!p) return undefined
  const cat = await loadBookCatalog()
  const book = cat.subjects.find((s) => s.subjectId === p.subjectId)?.books.find((b) => b.key === p.bookKey)
  const row = book?.questions.find((r) => r[0] === p.qid)
  if (!book || !row) return undefined
  return { book, row, chapter: chapterText(book, row[2]), section: sectionText(book, row[2], row[3]) }
}

/** The book reading order once the catalogue has loaded (null before). */
export function useBookOrder(needed: boolean): Map<string, BookQuestionInfo> | null {
  const [order, setOrder] = useState(bookIndex)
  useEffect(() => {
    if (!needed || order) return
    let live = true
    loadBookCatalog().then(
      () => live && setOrder(bookIndex()),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [needed, order])
  return order
}

/**
 * "As in your books": your own questions first (newest first), then the book questions subject by subject and book
 * by book, each book section by section in its reading order.
 */
export function byBook(order: Map<string, BookQuestionInfo> | null) {
  return (a: Question, b: Question): number => {
    const x = order?.get(a.id)?.rank
    const y = order?.get(b.id)?.rank
    if (x === undefined && y === undefined) return b.createdAt.localeCompare(a.createdAt)
    if (x === undefined) return -1
    if (y === undefined) return 1
    return x - y
  }
}
