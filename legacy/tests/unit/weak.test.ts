// The next three things to study: from wrong answers, missed recall and units passed over.
import { setToday } from './fakeDate'
import { weakSpots, type WeakInput } from '../../src/lib/weak'
import { buildIndex } from '../../src/lib/derive'
import { getState } from '../../src/store/store'
import { importSyllabus } from '../../src/store/actions'
import type { Attempt, LectureState, Question, Resource, Unit } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2027, 1, 4)

const units: Unit[] = [1, 2, 3, 4, 5].map((n) => ({ id: `u${n}`, label: `Unit ${n}`, title: `T${n}`, origin: 'manual', topics: [1, 2].map((i) => ({ id: `u${n}t${i}`, title: `topic ${n}.${i}`, subtopics: [], origin: 'manual' as const })) }))
importSyllabus('os', units, { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
const q = (id: string, topicId: string) => ({ id, subjectId: 'os', topicId }) as unknown as Question
const at = (questionId: string, result: 'correct' | 'incorrect', when = '2027-01-02T10:00:00Z'): Attempt => ({ id: questionId + when, questionId, at: when, response: '', result, mode: 'bank' })
const data = (more: Partial<WeakInput> = {}): WeakInput => ({ syllabi: getState().syllabi, questions: [], attempts: [], progress: {}, classroom: {}, resources: [], ...more })
const names = (d: WeakInput) => weakSpots(d).map((w) => w.unitId).join()

ok(weakSpots(data()).length === 0, 'nothing recorded: nothing to point at')

const wrong = data({ questions: [q('a', 'u2t1'), q('b', 'u2t2'), q('c', 'u3t1')], attempts: [at('a', 'incorrect'), at('b', 'incorrect'), at('c', 'incorrect')] })
ok(names(wrong) === 'u2,u3', 'units with wrong answers, the most first')
ok(weakSpots(wrong)[0].reasons.join() === '2 questions answered wrong' && weakSpots(wrong)[1].reasons.join() === '1 question answered wrong', 'with the reason in words')
ok(names({ ...wrong, attempts: [...wrong.attempts, at('c', 'correct', '2027-01-03T10:00:00Z')] }) === 'u2', 'a question since answered right no longer counts')

const lecture: LectureState = { resourceId: 'r', videoId: 'v', posSec: 0, notes: [], bookmarks: [], updatedAt: '', checkpoints: [
  { id: '1', sec: 1, prompt: 'p', lastResult: 'missed', createdAt: '' }, { id: '2', sec: 2, prompt: 'p', lastResult: 'recalled', createdAt: '' }] }
const res = { id: 'r', subjectId: 'os', videos: [{ id: 'v', title: 'L', sec: 0, done: true, topicIds: ['u4t1'] }] } as unknown as Resource
const recall = data({ classroom: { 'r:v': lecture }, resources: [res] })
ok(names(recall) === 'u4' && weakSpots(recall)[0].reasons.join() === '1 recall point missed', 'a missed recall point counts for the lecture’s unit')

// Unit 1 done, unit 3 started, unit 2 never touched: unit 2 was passed over. Units 4 and 5 are simply ahead.
const passed = data({ progress: { u1t1: { status: 'completed' }, u1t2: { status: 'completed' }, u3t1: { status: 'completed' } } })
ok(names(passed) === 'u2' && weakSpots(passed)[0].reasons.join() === 'passed over: not started, but later units are', 'a unit left behind is found; units still ahead are not')
ok(names({ ...passed, questions: [q('a', 'u2t1')], attempts: [at('a', 'correct')] }) === '', 'having answered its questions counts as having started it')

// Together, at most three, each with all its reasons, and somewhere to go.
const all = data({
  questions: [q('a', 'u2t2'), q('b', 'u4t1'), q('c', 'u4t2'), q('d', 'u5t1'), q('e', 'u1t1')],
  attempts: ['a', 'b', 'c', 'd', 'e'].map((i) => at(i, 'incorrect')),
  classroom: { 'r:v': lecture }, resources: [res], progress: { u3t1: { status: 'completed' } },
})
const top = weakSpots(all)
ok(top.length === 3 && top[0].unitId === 'u4' && top[0].reasons.length === 2, `the worst first, three at most (${top.map((t) => t.unitId)})`)
ok(top[0].topicId === 'u4t1' || top[0].topicId === 'u4t2', 'it names the topic to open')
ok(buildIndex(getState().syllabi).units.has(top[1].unitId), 'and the unit it is in')
const gone = data({ questions: [q('z', 'nowhere')], attempts: [at('z', 'incorrect')] })
ok(weakSpots(gone).length === 0, 'questions on topics no longer in the syllabus are ignored')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
