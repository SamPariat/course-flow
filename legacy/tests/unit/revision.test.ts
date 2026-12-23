// Dated review: a question you miss comes back the next day, then further apart each time you get it right on a
// later day; a topic you mark for review does the same each time you say you revised it.
import { advance, setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import { importSyllabus, recordAttempt, reviewTopic, setRevisionFlag } from '../../src/store/actions'
import { dueReviews, questionReview, topicReview } from '../../src/lib/review'
import type { Question } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const answer = (id: string, result: 'correct' | 'incorrect') => { advance(1); recordAttempt({ questionId: id, response: '', result, mode: 'practice' }) }
const rev = (id: string) => questionReview(getState().attempts.filter((a) => a.questionId === id))
const q = (id: string): Question => ({ id, subjectId: 'os', type: 'short', statement: id, createdAt: '', updatedAt: '' })
setSlice('questions', () => [q('a'), q('b')])
importSyllabus('os', [{ id: 'os-u1', label: 'Unit 1', title: 'U', origin: 'manual', topics: [{ id: 'os-t1', title: 'Paging', subtopics: [], origin: 'manual' }] }], { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })

setToday(2026, 3, 1)
answer('a', 'correct')
ok(rev('a') === null, 'a question you never missed is not reviewed')
answer('a', 'incorrect')
ok(rev('a')?.due === '2026-03-02', `a missed question is due the next day (${rev('a')?.due})`)
answer('a', 'correct')
ok(rev('a')?.due === '2026-03-02', 'getting it right on the same day does not push it away')
setToday(2026, 3, 2); answer('a', 'correct')
ok(rev('a')?.due === '2026-03-05', `right the next day: 3 days later (${rev('a')?.due})`)
setToday(2026, 3, 5); answer('a', 'correct')
ok(rev('a')?.due === '2026-03-12', `then 7 days (${rev('a')?.due})`)
setToday(2026, 3, 12); answer('a', 'incorrect')
ok(rev('a')?.due === '2026-03-13', 'missing it again starts over')
for (const [d, m] of [[13, 3], [16, 3], [23, 3], [8, 4]]) { setToday(2026, m, d); answer('a', 'correct') }
ok(rev('a') === null, 'after four spaced correct answers it is learnt and leaves the list')

setToday(2026, 5, 1)
answer('b', 'incorrect')
setRevisionFlag('os-t1', true)
let due = dueReviews(getState(), '2026-05-01')
ok(due.topics.length === 1 && due.topics[0].topicId === 'os-t1' && due.questions.length === 0, 'a topic you mark is due at once; the question not until tomorrow')
ok(due.next === '2026-05-02', `the next date is shown (${due.next})`)
due = dueReviews(getState(), '2026-05-04')
ok(due.questions.join() === 'b', 'overdue items stay on the list')
reviewTopic('os-t1')
ok(topicReview(getState().progress['os-t1'])?.due === '2026-05-02' && getState().progress['os-t1'].revisions?.length === 1, `after revising it comes back the next day (${topicReview(getState().progress['os-t1'])?.due})`)
setToday(2026, 5, 2); reviewTopic('os-t1')
ok(topicReview(getState().progress['os-t1'])?.due === '2026-05-05', 'then three days later')
setRevisionFlag('os-t1', false)
ok(topicReview(getState().progress['os-t1']) === null && getState().progress['os-t1'].revisions?.length === 2, 'removing it from review keeps the history')
setRevisionFlag('os-t1', true)
for (let d = 5; d < 8; d++) { setToday(2026, 6, d); reviewTopic('os-t1') }
ok(topicReview(getState().progress['os-t1']) === null && !getState().progress['os-t1'].revision, 'after five revisions it is done')
setSlice('questions', () => [q('a')])
ok(dueReviews(getState(), '2026-07-01').questions.length === 0, 'deleted questions are not listed')

if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
