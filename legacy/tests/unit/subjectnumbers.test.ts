// The Subjects pages show real numbers: lectures, syllabus questions, topics and days to the exam.
import { setToday } from './fakeDate'
import { applyVideoWatched, createDefaultState, plannerCourses } from '../../src/courseplanner/CourseFlow'
import { subjectNumbers, unitsOfLabel } from '../../src/lib/subjectNumbers'
import { RECEIVED_SYLLABI } from '../../src/data/receivedSyllabi'
import catalog from '../../src/data/bookQuestions.json'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2026, 12, 22)
;(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
;(globalThis as any).window = (globalThis as any).window ?? { location: { hash: '' } }

ok(unitsOfLabel('Unit IV & V (Ch. 8)').join() === '4,5' && unitsOfLabel('Unit 2').join() === '2' && unitsOfLabel('Unit II (Math)').join() === '2' && unitsOfLabel('Unit III & IV').join() === '3,4', 'a section says which units it serves')
ok(!unitsOfLabel('Unit V+').length && !unitsOfLabel('Unit IV+').length && !unitsOfLabel('No homework unit').length && !unitsOfLabel('Udemy Sec 1–5').length && !unitsOfLabel('YT 1–15').length, 'and sections outside the syllabus units say none')

const none = { questions: [], attempts: [], progress: {}, resources: [], prefs: {} } as any
const rows = (subject: string) => (catalog as any).subjects.find((s: any) => s.subjectId === subject).books.flatMap((b: any) => b.questions.map((q: any) => ({ id: `bk-${subject}-${b.key}-${q[0]}`, unit: q[5] })))
const syllabus = (subject: string) => ({ units: RECEIVED_SYLLABI.find((d) => d.subjectId === subject)!.units.map((u: any, i: number) => ({ ...u, id: `u${i + 1}`, topics: u.topics.map((t: any, j: number) => ({ ...t, id: `${subject}-${i}-${j}` })) })) }) as any
const start = createDefaultState()
const get = (subject: string, state = start, data = none) => subjectNumbers({ subjectId: subject, syllabus: syllabus(subject), courses: plannerCourses(state), data, bookRows: rows(subject), today: '2026-12-22' })

const os = get('os')
ok(os.units.map((u) => u.hours.toFixed(1)).join() === '7.7,9.0,10.7,6.0,13.1', `OS unit hours are the lectures' own (${os.units.map((u) => u.hours.toFixed(1))})`)
ok(Math.round(os.hours) === 46 && os.lectures.total === 216 && os.lectures.done === 0, `OS: 46 h, 216 lectures (${os.hours.toFixed(2)}, ${os.lectures.total})`)
ok(os.units.map((u) => u.questions.total).join() === '252,200,280,160,284' && os.questions.total === 1176, `OS syllabus questions per unit (${os.units.map((u) => u.questions.total)})`)
ok(os.units.reduce((n, u) => n + u.lectures.total, 0) === 216 && os.split && os.outside < 0.05, 'every OS lecture is in a unit')

// A tick counts at once.
const one = applyVideoWatched(start, 'plan:os_full', { id: 'L1' } as any, true, '2026-12-22')
const after = get('os', one)
ok(after.lectures.done === 1 && after.units[0].lectures.done === 1 && after.units[0].watched > 0 && after.units[1].watched === 0 && after.watched > 0, 'ticking a lecture counts in its unit and the total')

const adc = get('adc')
const sum = adc.units.reduce((n, u) => n + u.hours, 0)
ok(adc.units.some((u) => u.sharedWith.length) && sum + adc.outside > adc.hours + 0.05, `ADC lectures covering two units show under both, marked shared (${sum.toFixed(1)} + ${adc.outside.toFixed(1)} vs ${adc.hours.toFixed(1)})`)
ok(adc.outside > 5 && adc.outside < adc.hours, 'and lectures outside the syllabus units are shown apart')

const daa = get('daa')
const perVideo = 24.06 / 84
const near = (a: number, b: number) => Math.abs(a - b) < 0.02
ok(daa.split && daa.lectures.total === 465, `DAA is split by syllabus unit (${daa.lectures.total} lectures)`)
ok(near(daa.units[2].hours, 24 * perVideo) && near(daa.units[3].hours, 9 * perVideo) && near(daa.units[4].hours, 2 * perVideo), `Units 3 to 5 are the approved YouTube lectures (${daa.units.map((u) => u.hours.toFixed(2))})`)
ok(daa.units[0].lectures.total === 40 + 29 && daa.units[1].lectures.total === 29 + 11, `Unit 1 is Udemy 4 and 5 with 29 videos, Unit 2 is Udemy 20 with 11 (${daa.units.map((u) => u.lectures.total)})`)
ok(near(daa.units.reduce((n, u) => n + u.hours, 0) + daa.outside, daa.hours) && daa.outside > 40, `the rest is outside the syllabus and counted once (${daa.outside.toFixed(1)} h of ${daa.hours.toFixed(1)})`)
const sorted = applyVideoWatched(start, 'plan:ab_dsa_algo', { id: 'Y72' } as any, true, '2026-12-22')
ok(get('daa', sorted).units[4].lectures.done === 1 && get('daa', sorted).units[0].lectures.done === 0, 'a video ticked counts in its own unit')

// What to watch next, and lectures watched outside the units.
ok(os.next?.videoId === 'L1' && after.next?.videoId === 'L2' && after.units[0].next?.videoId === 'L2', `next is the first lecture not watched (${after.next?.videoId})`)
const early = get('daa', applyVideoWatched(start, 'plan:ab_dsa_algo', { id: daa.next!.videoId } as any, true, '2026-12-22'))
ok(early.outsideWatched > 0 && near(early.outsideWatched, early.watched) && early.units.every((u) => u.watched === 0), 'a lecture before Unit 1 counts as watched outside the units')
ok(after.outsideWatched < 0.01, 'and one inside a unit does not')

// Questions, topics and the exam.
const q = rows('os').find((r: any) => r.unit === 2)!.id
const data = { ...none, attempts: [{ questionId: q, at: '2026-12-22T10:00:00Z', mode: 'self', correct: true }], progress: { 'os-0-0': { status: 'completed' } },
  questions: [{ id: 'mine', subjectId: 'os', unitId: 'u1', type: 'short' }],
  prefs: { assessments: { a: { id: 'a', subjectId: 'os', kind: 'endsem', title: 'End sem', date: '2027-01-05' }, b: { id: 'b', subjectId: 'os', kind: 'quiz', title: 'Quiz', date: '2026-12-24' } } } }
const d = get('os', start, data)
ok(d.questions.done === 1 && d.units[1].questions.done === 1 && d.units[0].questions.total === 253, 'attempted questions are done; your own questions count too')
ok(d.topics.done === 1 && d.units[0].topics.done === 1 && d.topics.total === 51, `topics ticked (${d.topics.done} of ${d.topics.total})`)
ok(d.exam?.date === '2027-01-05' && d.exam.days === 14, `days to the exam, from your mid or end sem date (${d.exam?.days})`)

const se = get('se')
ok(se.units[0].topicLecture['se-0-0']?.videoId === 'L1' && se.units[0].topicLecture['se-0-0'].resId === 'plan:se_nptel', 'an SE topic links to its first lecture')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
