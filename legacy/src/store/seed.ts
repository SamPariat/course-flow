import { useSyncExternalStore } from 'react'
import { RECEIVED_SYLLABI } from '../data/receivedSyllabi'
import { getState, saveNow, setSlice, storage } from './store'
import { addQuestions, FIRST_ESTIMATE, firstEstimates, importSyllabus } from './actions'
import { nowIso } from '../lib/dates'
import { bookIdPrefix, bookQuestionId, loadBookCatalog, rowsInScope, toQuestion, type BookCatalog, type BookScope } from '../lib/bookQuestions'
import type { AppData, PlaylistVideo, Question, Resource, SubjectId, Syllabus } from '../types/models'
import { LECTURE_PLAYLISTS, topicIdOf, videoUrl, playlistUrl, type PlaylistSpec } from '../data/lectures'

/**
 * One-time setup for a new browser: the syllabi the owner supplied are imported for their subjects.
 * Resources are never added automatically. Runs once; anything removed later stays removed.
 * Browsers that already had data (version 1) are not touched: their syllabi are already in place.
 */
const KEY = 'seeded'
const SYLLABI = 'received-syllabi'

export function applySeeds(hadDataBefore: boolean): void {
  let done: string[] = []
  try {
    done = storage.load<string[]>(KEY) ?? []
  } catch {
    done = []
  }
  if (done.includes(SYLLABI)) return
  if (!hadDataBefore) importReceivedSyllabi()
  try {
    storage.save(KEY, [...done, SYLLABI])
  } catch {
    /* storage blocked: the sidebar already says data is not being saved */
  }
}

/** Imports the supplied syllabi for subjects that have none yet (a new browser, or a new account). */
export function importReceivedSyllabi(): void {
  for (const doc of RECEIVED_SYLLABI) {
    const s = getState()
    if (s.syllabi[doc.subjectId] || !s.subjects.some((x) => x.id === doc.subjectId)) continue
    importSyllabus(
      doc.subjectId,
      doc.units,
      { kind: 'received', label: doc.label, docId: doc.id, fileName: doc.fileName, importedAt: nowIso(), rawText: doc.rawText },
      doc.meta?.code ? { code: doc.meta.code } : undefined,
    )
  }
}

/* ----------------------------------------------------------- questions from your books */

/** The owner asked (11 Dec 2026) for the questions in their books to be in the bank: added once per account. */
export const BOOK_QUESTIONS = 'book-questions-2026-12-11'
/** Questions found missing by an audit of the books after the first seeding (see scripts/add-missed-book-questions.py). */
export const BOOK_ADDITIONS = 'book-questions-additions-2026-12-11'
export const ADDED_LATER: Record<string, string[]> = {
  'adc-H': ['4.29', '9.33', '9.34'],
  'daa-H': ['1.4#1', '1.4#2', '1.4#3', '1.4#4'],
  'os-S': ['17.7', '17.8', '17.9', '17.10'],
}

export type BookSeedState =
  | { phase: 'idle' | 'running' }
  | { phase: 'done'; added: number; scope: Exclude<BookScope, 'none'> }
  | { phase: 'failed'; error: string }

let seedState: BookSeedState = { phase: 'idle' }
const seedListeners = new Set<() => void>()
function setSeed(s: BookSeedState) {
  seedState = s
  seedListeners.forEach((l) => l())
}
export function getBookSeed(): BookSeedState {
  return seedState
}
export function useBookSeed(): BookSeedState {
  return useSyncExternalStore((cb) => (seedListeners.add(cb), () => seedListeners.delete(cb)), () => seedState)
}

let running: Promise<void> | null = null

/** Software Engineering arrived after the other subjects: accounts that already exist get it once. */
export const SE_SUBJECT = 'se-subject-2026-12-22'

/**
 * Gives an existing account the SE syllabus (if the subject has none) and Pressman's questions (if its questions were
 * added from the books before SE was among them). Once: what is removed afterwards stays removed.
 */
export async function addSeOnce(): Promise<void> {
  const s = getState()
  if (s.prefs.added?.includes(SE_SUBJECT) || !s.subjects.some((x) => x.id === 'se')) return
  const doc = RECEIVED_SYLLABI.find((d) => d.subjectId === 'se')!
  if (!s.syllabi.se)
    importSyllabus('se', doc.units, { kind: 'received', label: doc.label, docId: doc.id, fileName: doc.fileName, importedAt: nowIso(), rawText: doc.rawText })
  if (getState().prefs.added?.includes(BOOK_QUESTIONS) && !getState().questions.some((q) => q.id.startsWith('bk-se-'))) {
    let cat
    try {
      cat = await loadBookCatalog()
    } catch {
      return // tried again next time
    }
    if (getState().prefs.added?.includes(SE_SUBJECT)) return
    const se = cat.subjects.find((c) => c.subjectId === 'se')
    if (se) {
      const now = nowIso()
      const data = getState()
      const build = (scope: BookScope) => se.books.flatMap((b) => rowsInScope(b, scope).map((r) => toQuestion(se, b, r, data, now)))
      if ('error' in addQuestions(build('all')) && 'error' in addQuestions(build('syllabus'))) return
    }
  }
  setSlice('prefs', (p) => ({ ...p, added: [...(p.added ?? []), SE_SUBJECT] }))
}

/**
 * Adds every question printed in the owner's books (OS, CN, DAA, ADC, SE) to the question bank, once per account.
 * The mark is kept in the account's preferences, so a book removed later is not added back on another device.
 * If this browser cannot store them all, the syllabus questions alone are added (and the bank says so).
 */
export function addBookQuestionsOnce(): Promise<void> {
  addLecturesOnce()
  const added = getState().prefs.added ?? []
  if (added.includes(BOOK_QUESTIONS)) return (added.includes(BOOK_ADDITIONS) ? Promise.resolve() : addMissedOnce()).then(addSeOnce)
  if (running) return running
  setSeed({ phase: 'running' })
  running = (async () => {
    try {
      const cat = await loadBookCatalog()
      if (getState().prefs.added?.includes(BOOK_QUESTIONS)) return setSeed({ phase: 'idle' })
      const subjects = cat.subjects.filter((c) => getState().subjects.some((s) => s.id === c.subjectId))
      const build = (scope: BookScope) => {
        const now = nowIso()
        const data = getState()
        return subjects.flatMap((s) => s.books.flatMap((b) => rowsInScope(b, scope).map((r) => toQuestion(s, b, r, data, now))))
      }
      let scope: 'all' | 'syllabus' = 'all'
      let res = addQuestions(build('all'))
      if ('error' in res) {
        scope = 'syllabus'
        res = addQuestions(build('syllabus'))
      }
      if ('error' in res) return setSeed({ phase: 'failed', error: res.error })
      setSlice('prefs', (p) => ({ ...p, added: [...(p.added ?? []), BOOK_QUESTIONS, BOOK_ADDITIONS] }))
      await addSeOnce() // a new account has its questions already: this marks it done
      setSeed({ phase: 'done', added: res.added, scope })
    } catch {
      setSeed({ phase: 'failed', error: 'The list of book questions could not be loaded.' })
    } finally {
      running = null
    }
  })()
  return running
}

let addingMissed: Promise<void> | null = null

/**
 * For a bank filled before the audit: adds the questions found missing, to each book still in the bank (a removed book
 * stays removed), and only those on syllabus sections where only the syllabus questions of that book were kept. Once.
 */
function addMissedOnce(): Promise<void> {
  if (addingMissed) return addingMissed
  addingMissed = (async () => {
    try {
      const cat = await loadBookCatalog()
      if (getState().prefs.added?.includes(BOOK_ADDITIONS)) return
      const data = getState()
      const now = nowIso()
      const list: Question[] = []
      for (const s of cat.subjects)
        for (const b of s.books) {
          const later = ADDED_LATER[`${s.subjectId}-${b.key}`]
          if (!later) continue
          const prefix = bookIdPrefix(s.subjectId, b.key)
          const mine = data.questions.filter((q) => q.id.startsWith(prefix))
          if (!mine.length) continue
          const syllabus = new Set(b.questions.filter((r) => r[6] === 1).map((r) => bookQuestionId(s.subjectId, b.key, r[0])))
          const whole = mine.some((q) => !syllabus.has(q.id))
          for (const r of b.questions) if (later.includes(r[0]) && (whole || r[6] === 1)) list.push(toQuestion(s, b, r, data, now))
        }
      const res = list.length ? addQuestions(list) : { added: 0 }
      if ('error' in res) return
      setSlice('prefs', (p) => ({ ...p, added: [...(p.added ?? []), BOOK_ADDITIONS] }))
    } catch {
      /* the catalogue could not load: tried again next time */
    } finally {
      addingMissed = null
    }
  })()
  return addingMissed
}

/**
 * Adds the lecture playlists the owner sent (src/data/lectures.ts) to Learning Resources, once per account: each lecture
 * with its length and link, placed under the syllabus topics its title names when that syllabus is the subject's.
 * A playlist deleted later is not added back.
 */
export function addLecturesOnce(): void {
  for (const p of LECTURE_PLAYLISTS) if (!getState().prefs.added?.includes(p.added)) addPlaylist(p)
}

/** Adds one of the owner's playlists if it is not there, and notes that it has been added. */
function addPlaylist(p: PlaylistSpec): boolean {
  const s = getState()
  if (!s.subjects.some((x) => x.id === p.subjectId)) return false
  const mark = () => { if (!getState().prefs.added?.includes(p.added)) setSlice('prefs', (x) => ({ ...x, added: [...(x.added ?? []), p.added] })) }
  if (s.resources.some((r) => r.id === p.id)) {
    mark()
    return false
  }
  const syl = s.syllabi[p.subjectId]
  const topics = new Map((syl?.units ?? []).flatMap((u) => u.topics.map((t) => [t.id, u.id] as const)))
  const units = new Set((syl?.units ?? []).map((u) => u.id))
  const now = nowIso()
  const videos: PlaylistVideo[] = p.lectures.map((l, i) => {
    const topicIds = l.topics.map((n) => topicIdOf(p.docId, n)).filter((id) => topics.has(id))
    const unit = l.unit ? `${p.docId}-u${l.unit}` : topicIds.length ? topics.get(topicIds[0]) : undefined
    return { id: `yt-${l.yt}`, title: l.title, sec: l.sec, done: false, url: videoUrl(p, l, i), ...(topicIds.length ? { topicIds } : {}), ...(unit && units.has(unit) ? { unitId: unit } : {}) }
  })
  const r: Resource = {
    id: p.id, title: p.title, type: 'playlist', subjectId: p.subjectId, url: playlistUrl(p), notes: `YouTube playlist by ${p.channel}.`,
    status: 'not-started', videos, createdAt: now, updatedAt: now,
  }
  setSlice('resources', (l) => [...l, r])
  mark()
  return true
}

/* ----------------------------------------------------------- bringing the site's own content back */

export interface MissingContent {
  syllabi: SubjectId[]
  /** Subjects with none of their book questions left. A single book taken out was your choice and is not counted. */
  questions: SubjectId[]
  playlists: string[]
}

const BOOK_SUBJECTS: SubjectId[] = ['os', 'cn', 'daa', 'adc', 'se']

/** What came with the site and is gone, such as after the reset it used to have. Nothing while a new browser is still being filled. */
export function missingBuiltin(d: AppData): MissingContent {
  const added = d.prefs.added ?? []
  const here = (id: SubjectId) => d.subjects.some((s) => s.id === id)
  if (!added.includes(BOOK_QUESTIONS)) return { syllabi: [], questions: [], playlists: [] }
  const withQuestions = new Set(d.questions.filter((q) => q.id.startsWith('bk-')).map((q) => q.subjectId))
  return {
    syllabi: RECEIVED_SYLLABI.map((x) => x.subjectId).filter((id, i, all) => all.indexOf(id) === i && here(id) && !d.syllabi[id]),
    questions: BOOK_SUBJECTS.filter((id) => here(id) && !withQuestions.has(id)),
    playlists: LECTURE_PLAYLISTS.filter((p) => added.includes(p.added) && here(p.subjectId) && !d.resources.some((r) => r.id === p.id)).map((p) => p.id),
  }
}

/** The syllabi and their first estimates, as the site came with them. */
export function builtinSyllabi(): Pick<AppData, 'syllabi' | 'topicMeta'> {
  const at = nowIso()
  const docs = RECEIVED_SYLLABI.filter((doc, i, all) => all.findIndex((x) => x.subjectId === doc.subjectId) === i)
  return {
    syllabi: Object.fromEntries(docs.map((doc): [SubjectId, Syllabus] => [doc.subjectId, {
      subjectId: doc.subjectId, units: doc.units, updatedAt: at, editedAfterImport: false, meta: doc.meta?.code ? { code: doc.meta.code } : undefined,
      source: { kind: 'received', label: doc.label, docId: doc.id, fileName: doc.fileName, importedAt: at, rawText: doc.rawText },
    }])),
    topicMeta: firstEstimates(docs.flatMap((doc) => doc.units), {}, FIRST_ESTIMATE),
  }
}

/** Every question of the owner's books, as first added. */
export function builtinQuestions(cat: BookCatalog, scope: BookScope): Question[] {
  const now = nowIso()
  const data = getState()
  return cat.subjects.filter((c) => data.subjects.some((s) => s.id === c.subjectId))
    .flatMap((s) => s.books.flatMap((b) => rowsInScope(b, scope).map((r) => toQuestion(s, b, r, data, now))))
}

/** Puts back everything that came with the site and is not there. Your own data is never touched. */
export async function restoreBuiltin(): Promise<{ syllabi: number; questions: number; playlists: number; error?: string }> {
  const before = Object.keys(getState().syllabi).length
  importReceivedSyllabi()
  const syllabi = Object.keys(getState().syllabi).length - before
  const playlists = LECTURE_PLAYLISTS.filter(addPlaylist).length
  let questions = 0
  let error: string | undefined
  try {
    const cat = await loadBookCatalog()
    let res = addQuestions(builtinQuestions(cat, 'all'))
    if ('error' in res) res = addQuestions(builtinQuestions(cat, 'syllabus'))
    if ('error' in res) error = res.error
    else {
      questions = res.added
      setSlice('prefs', (p) => ({ ...p, added: [...new Set([...(p.added ?? []), BOOK_QUESTIONS, BOOK_ADDITIONS, SE_SUBJECT])] }))
    }
  } catch {
    error = 'The list of book questions could not be loaded. Check your connection and try again.'
  }
  saveNow()
  return { syllabi, questions, playlists, error }
}
