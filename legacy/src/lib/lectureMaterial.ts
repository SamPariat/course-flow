/**
 * Which catalogue questions a study-plan section assigns. The reading lists name problems by number
 * ("Lathi Prob 2.1-1–2.1-8"), so they are matched exactly, and only when the edition is the one in the catalogue.
 */
import type { SubjectId } from '../types/models'
import { getState } from '../store/store'
import { bookQuestionId, loadBookCatalog, type BookQuestionRow, type CatalogBook, type CatalogSubject } from './bookQuestions'

/** Names the reading lists use, and the catalogue book each means. */
const ALIAS: Record<string, string> = { Galvin: 'Silberschatz', CLRS: 'Cormen' }
const NAMES = ['Galvin', 'Silberschatz', 'Lathi', 'Haykin', 'Couch', 'Forouzan', 'Tanenbaum', 'Kurose', 'Stallings', 'Pressman', 'Sommerville', 'Cormen', 'CLRS', 'Horowitz', 'Goodrich', 'Kleinberg']
const NAME_RE = new RegExp(NAMES.join('|'), 'g')

/** The text cut into stretches, each belonging to the book it was last named in. */
function byBook(text: string): { name: string; text: string }[] {
  const hits = [...text.matchAll(NAME_RE)]
  return hits.map((h, i) => ({ name: ALIAS[h[0]] ?? h[0], text: text.slice(h.index, hits[i + 1]?.index ?? text.length) }))
}

const NUMBER = String.raw`\d+(?:\.\d+)?-\d+|\d+\.\d+`
const PROBLEM = new RegExp(String.raw`(?<![\d.-])(${NUMBER})(?![\d])(?:\s*–\s*(${NUMBER}))?`, 'g')

/** "Ch. 3 Problems 19–34": numbers counted inside a chapter. */
const BY_CHAPTER = /Ch\.\s*(\d+)\s+(?:Practice Set|Problems|Exercises)\s+Q?(\d+)(?![\d.-])(?:\s*–\s*Q?(\d+))?/g

/** "§3.4 Ex 1–8": Horowitz–Sahni's numbers start again in each section ("3.4#1" in the catalogue). */
const BY_SECTION = /§(\d+\.\d+)\s+Ex\s+(\d+)(?:\s*–\s*(\d+))?/g

export function problemRanges(text: string): { book: string; from: string; to: string }[] {
  return byBook(text).flatMap((s) => [
    ...[...s.text.matchAll(PROBLEM)].map((m) => ({ book: s.name, from: m[1], to: m[2] ?? m[1] })),
    ...[...s.text.matchAll(BY_CHAPTER)].map((m) => ({ book: s.name, from: `${m[1]}.${m[2]}`, to: `${m[1]}.${m[3] ?? m[2]}` })),
    ...[...s.text.matchAll(BY_SECTION)].map((m) => ({ book: s.name, from: `${m[1]}#${m[2]}`, to: `${m[1]}#${m[3] ?? m[2]}` })),
  ])
}

/** "2.1-3" → ["2.1-", 3]; "1.12" → ["1.", 12] */
function split(id: string): [string, number] {
  const m = /^(.*[.#-])(\d+)$/.exec(id)
  return m ? [m[1], Number(m[2])] : [id, 0]
}

function inRange(id: string, from: string, to: string): boolean {
  if (id === from || id === to) return true
  const [p, n] = split(id)
  const [a, i] = split(from)
  const [b, j] = split(to)
  return p === a && a === b && n >= i && n <= j
}

const nameOf = (book: CatalogBook) => NAMES.find((n) => book.short.startsWith(n)) ?? book.short
const editionOf = (book: CatalogBook) => Number(/\b(\d+)e\b/.exec(book.short)?.[1]) || 0

/** The editions a reading list states for a book: "(5th ed.)", "(8th/9th ed.)". */
function statedEditions(read: string, name: string): number[] {
  return byBook(read)
    .filter((s) => s.name === name)
    .flatMap((s) => [...s.text.matchAll(/\(([\d/a-z]+) ed\.\)/g)].flatMap((m) => m[1].split('/').map((x) => parseInt(x, 10))))
    .filter(Boolean)
}

export type Assigned = { problems: string; read: string } | { ids: string[]; book: string }

export function assignedQuestions(subject: CatalogSubject | undefined, from: Assigned): { matched: { book: CatalogBook; row: BookQuestionRow }[]; mismatched: string[] } {
  const matched: { book: CatalogBook; row: BookQuestionRow }[] = []
  const mismatched: string[] = []
  const ranges = 'ids' in from ? from.ids.map((id) => ({ book: from.book, from: id, to: id })) : problemRanges(from.problems)
  for (const book of subject?.books ?? []) {
    const name = nameOf(book)
    const mine = ranges.filter((r) => r.book === name)
    if (!mine.length) continue
    const editions = 'read' in from ? statedEditions(from.read, name) : []
    if (editions.length && editionOf(book) && !editions.includes(editionOf(book))) {
      const n = editions[0]
      mismatched.push(`${book.short} (the reading follows the ${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'} edition)`)
      continue
    }
    const found = book.questions.filter((row) => mine.some((r) => inRange(row[0], r.from, r.to)))
    matched.push(...found.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map((row) => ({ book, row })))
  }
  return { matched, mismatched }
}

/** The questions of a homework unit that are in your question bank. */
export async function unitQuestions(unit: { subjectId: string; problems: string; read: string; ids?: string[]; book?: string }): Promise<string[]> {
  const subject = (await loadBookCatalog()).subjects.find((x) => x.subjectId === unit.subjectId)
  const inBank = new Set(getState().questions.map((q) => q.id))
  return assignedQuestions(subject, unit.ids ? { ids: unit.ids, book: unit.book! } : unit).matched
    .map(({ book, row }) => bookQuestionId(unit.subjectId as SubjectId, book.key, row[0]))
    .filter((id) => inBank.has(id))
}
