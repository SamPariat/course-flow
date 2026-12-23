// Software Engineering is a whole subject: its syllabus and Pressman's questions, for new accounts and existing ones.
import { readFileSync } from 'node:fs'
import { RECEIVED_SYLLABI } from '../../src/data/receivedSyllabi'
import { primeBookCatalog, type BookCatalog } from '../../src/lib/bookQuestions'
import { BOOK_ADDITIONS, BOOK_QUESTIONS, addSeOnce } from '../../src/store/seed'
import { emptyData, getState, replaceAll, setSlice } from '../../src/store/store'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

const doc = RECEIVED_SYLLABI.find((d) => d.subjectId === 'se')
ok(!!doc && doc.units.length === 5 && doc.units.reduce((n, u) => n + u.topics.length, 0) === 18, 'the SE syllabus: 5 units, 18 topics')

const cat = JSON.parse(readFileSync('src/data/bookQuestions.json', 'utf8')) as BookCatalog
const se = cat.subjects.find((s) => s.subjectId === 'se')
const rows = se?.books.flatMap((b) => b.questions) ?? []
ok(se?.docId === doc?.id && rows.length === 385 && new Set(rows.map((r) => r[0])).size === 385, `all 385 Pressman problems once (${rows.length})`)
ok(!!se && se.books.map((b) => b.pages).join() === '400,530', 'matching your two PDF parts (400 and 530 pages)')
ok(!!se && se.books.every((b) => b.questions.length === b.ord.length && b.questions.every((r) => r[4]! >= 1 && r[4]! <= b.pages && !!b.chapters[r[2]] && !!b.sections[r[3]])), 'each with a page inside its file, a chapter and a section')
ok(rows.filter((r) => r[6] === 1).every((r) => r[5] >= 1 && r[5] <= 5) && rows.some((r) => r[6] === 1) && rows.some((r) => r[6] === 0), 'syllabus ones carry their unit')

primeBookCatalog(cat)
const existing = () => { const d = emptyData(); d.prefs = { ...d.prefs, added: [BOOK_QUESTIONS, BOOK_ADDITIONS] }; return d }
const seQs = () => getState().questions.filter((q) => q.id.startsWith('bk-se-')).length

async function run() {
  replaceAll(existing())
  setSlice('syllabi', () => ({}) as never)
  await addSeOnce()
  ok(getState().syllabi.se?.units.length === 5, 'an existing account gets the syllabus')
  ok(seQs() === 385, `and the questions (${seQs()})`)
  ok(getState().questions.find((q) => q.id.startsWith('bk-se-') && q.unitId === `${doc!.id}-u1`) !== undefined, 'linked to their units')
  setSlice('questions', () => [])
  setSlice('syllabi', () => ({}) as never)
  await addSeOnce()
  ok(seQs() === 0 && !getState().syllabi.se, 'only once: what you remove stays removed')

  replaceAll(existing())
  setSlice('subjects', (s) => s.filter((x) => x.id !== 'se'))
  await addSeOnce()
  ok(seQs() === 0, 'nothing for someone who removed the subject')

  const own = existing()
  own.syllabi = { se: { subjectId: 'se', units: [], meta: {} } } as never
  replaceAll(own)
  await addSeOnce()
  ok(getState().syllabi.se.units.length === 0, 'a syllabus you made yourself is left alone')

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  if (fails) process.exit(1)
}
void run()
