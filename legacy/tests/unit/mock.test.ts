// Timed mock tests: which questions can be asked, how the paper is marked, what is saved, and that a test in
// progress survives a reload with its clock still running.
import { advance, setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import { importSyllabus, saveMockResult } from '../../src/store/actions'
import { dueReviews } from '../../src/lib/review'
import { gradeMock, loadRun, mockPool, mockRecord, saveRun, secondsLeft, weakUnits, type MockRun } from '../../src/lib/mock'
import type { Question } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const q = (id: string, p: Partial<Question>): Question => ({ id, subjectId: 'os', type: 'short', statement: id, createdAt: '', updatedAt: '', ...p })

const questions = [
  q('m', { type: 'mcq', options: ['x', 'y'], correctOption: 1, unitId: 'os-u1' }),
  q('n', { type: 'numerical', answer: '10', unitId: 'os-u1' }),
  q('s', { type: 'short', unitId: 'os-u2' }),
  q('t', { type: 'short', unitId: 'os-u2' }),
  q('bk-os-S-1.1', { type: 'book', statement: 'S — 1.1' }),
  q('bk-os-S-1.2', { type: 'book', statement: 'S — 1.2\n\nTyped in.' }),
  q('bk-os-T-1.1', { type: 'book', statement: 'T — 1.1' }),
  q('other', { subjectId: 'cn' }),
]
ok(mockPool(questions, 'os', new Set()).map((x) => x.id).join() === 'm,n,s,t,bk-os-S-1.2', 'only questions you can read on this device are asked')
ok(mockPool(questions, 'os', new Set(['os-T'])).some((x) => x.id === 'bk-os-T-1.1'), 'a linked book adds its questions')

setToday(2026, 4, 1)
const run: MockRun = { id: 'mock-1', subjectId: 'os', ids: ['m', 'n', 's', 't'], minutes: 10, startedAt: Date.now(), answers: {}, self: {}, submittedAt: null }
ok(secondsLeft(run, Date.now()) === 600, 'the clock starts with the time you chose')
saveRun(run)
advance(4)
ok(secondsLeft(loadRun()!, Date.now()) === 360, 'after a reload the clock has kept running')
advance(20)
ok(secondsLeft(run, Date.now()) === 0, 'and stops at zero')

const sat: MockRun = { ...run, answers: { m: '1', n: '12', s: 'because', t: '' }, submittedAt: run.startedAt + 7 * 60000 }
let g = gradeMock(sat, questions)
ok(g.map((x) => x.result).join() === 'correct,incorrect,unmarked,unanswered', `keyed questions are marked for you, the rest wait (${g.map((x) => x.result)})`)
g = gradeMock({ ...sat, self: { s: 'correct' } }, questions)
ok(g[2].result === 'correct', 'your own mark counts')

const rec = mockRecord({ ...sat, self: { s: 'correct' } }, questions)
ok(rec.correct === 2 && rec.total === 4 && rec.tookSec === 420 && rec.minutes === 10, `score and time are kept (${rec.correct}/${rec.total} in ${rec.tookSec}s)`)
ok(rec.units['os-u1'].join() === '1,2' && rec.units['os-u2'].join() === '1,2', 'per unit marks are kept')
ok(mockRecord({ ...sat, submittedAt: run.startedAt + 60 * 60000 }, questions).tookSec === 600, 'time taken never exceeds the limit')
ok(weakUnits({ ...rec, units: { a: [1, 2], b: [3, 3], c: [0, 2], d: [2, 3] } }).map((u) => u.unitId).join() === 'c,a', 'units under 60% are listed, weakest first')

importSyllabus('os', [{ id: 'os-u1', label: 'Unit 1', title: 'U', origin: 'manual', topics: [] }], { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
setSlice('questions', () => questions)
saveMockResult({ ...sat, self: { s: 'correct' } })
ok(getState().prefs.mocks?.['mock-1']?.correct === 2, 'the result is saved with your account')
ok(getState().attempts.map((a) => `${a.questionId}:${a.result}`).join() === 'm:correct,n:incorrect,s:correct', 'answered questions go into your history, unanswered ones do not')
ok(dueReviews(getState(), '2026-04-02').questions.join() === 'n', 'what you got wrong comes back for review')
saveMockResult({ ...sat, self: { s: 'correct' } })
ok(getState().attempts.length === 3, 'saving twice records nothing twice')
for (let i = 2; i < 70; i++) { advance(1); saveMockResult({ ...sat, id: `mock-${i}`, answers: {}, submittedAt: Date.now() }) }
ok(Object.keys(getState().prefs.mocks!).length === 50 && !getState().prefs.mocks!['mock-1'], 'the 50 newest results are kept')

saveRun(null)
ok(loadRun() === null, 'a finished or discarded test is cleared')

if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
