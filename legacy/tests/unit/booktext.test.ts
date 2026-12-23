// A book question holds only its reference until you type the question in from your own book. Your text sits
// under the reference in the same record (so it syncs and is searchable), and Practice knows which books still
// need linking to be readable.
import { getState, setSlice } from '../../src/store/store'
import { saveBookText } from '../../src/store/actions'
import { bookParts, booksToLink, withBookText } from '../../src/lib/bookQuestions'
import type { Question } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

const ref = 'Silberschatz 10e — Exercise 5.3 · §5.3 Scheduling Algorithms · PDF page 301'
ok(bookParts(ref).ref === ref && bookParts(ref).text === '', 'a question as added has a reference and no text')
const typed = withBookText(ref, '  Five processes arrive at time 0.\n\nWhich order gives the lowest average wait?  ')
ok(bookParts(typed).ref === ref, 'the reference line is kept')
ok(bookParts(typed).text === 'Five processes arrive at time 0.\n\nWhich order gives the lowest average wait?', `the typed text comes back whole (${JSON.stringify(bookParts(typed).text)})`)
ok(bookParts(withBookText(typed, 'Shorter.')).text === 'Shorter.', 'typing again replaces the text instead of adding to it')
ok(withBookText(typed, '   ') === ref, 'clearing the text leaves the reference alone')

const now = '2026-01-01T00:00:00.000Z'
const q = (id: string, statement: string, type: Question['type'] = 'book'): Question => ({ id, subjectId: 'os', type, statement, createdAt: now, updatedAt: now })
setSlice('questions', () => [q('bk-os-S-5.3', ref), q('bk-os-S-5.4', ref), q('bk-os-T-2.1', ref), q('q-mine', 'My own question', 'short')])

saveBookText('bk-os-S-5.3', { text: 'Which order?', answer: ' Shortest job first. ' })
let saved = getState().questions[0]
ok(bookParts(saved.statement).text === 'Which order?' && saved.answer === 'Shortest job first.' && saved.type === 'book', 'the text and answer are saved on the question, which stays a book question')
ok(saved.updatedAt !== now && saved.createdAt === now, 'the change is dated, so it syncs')
saveBookText('bk-os-S-5.3', { text: 'Which order?', answer: '' })
saved = getState().questions[0]
ok(saved.answer === undefined && bookParts(saved.statement).text === 'Which order?', 'an emptied answer is removed')
saveBookText('q-mine', { text: 'changed', answer: 'x' })
ok(getState().questions[3].statement === 'My own question' && !getState().questions[3].answer, 'your other questions are not touched')

const need = booksToLink(getState().questions, new Set(['os-T']))
ok(need.length === 1 && need[0].bookId === 'os-S' && need[0].count === 1, `only the unlinked book with unreadable questions is listed (${JSON.stringify(need)})`)
ok(booksToLink(getState().questions, new Set(['os-S', 'os-T'])).length === 0, 'nothing to link once every book is linked')

if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
