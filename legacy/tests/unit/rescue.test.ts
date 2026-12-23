// The exam rescue plan: what to do deeply, what to skim and what to leave when the time is short.
import { rescuePlan, type RescueTopic } from '../../src/lib/rescue'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const topic = (id: string, unitId: string, more: Partial<RescueTopic> = {}): RescueTopic => ({ id, title: id, unitId, unitTitle: unitId, minutes: 60, done: false, priority: 1, weak: false, ...more })
const topics = [topic('a1', 'A'), topic('a2', 'A'), topic('b1', 'B'), topic('b2', 'B'), topic('c1', 'C'), topic('c2', 'C')]
const run = (more = {}) => rescuePlan({ topics, unitMarks: { A: 40, B: 20, C: 10 }, today: '2027-01-04', examDate: '2027-01-10', minutesPerDay: 60, ...more })
const level = (p: ReturnType<typeof run>, id: string) => p.topics.find((t) => t.id === id)?.level

// Plenty of time: everything deep.
const all = run({ minutesPerDay: 600 })
ok(all.topics.every((t) => t.level === 'deep'), 'with plenty of time every topic is done deeply')

// 6 days before the exam, the last kept for revision: 5 x 60 = 300 minutes for 6 topics of 60.
const p = run()
ok(p.studyDays === 5 && p.budgetMin === 300 && p.revisionDay === '2027-01-09', `the day before the exam is kept for revision (${p.studyDays}, ${p.revisionDay})`)
ok(p.usedMin <= p.budgetMin, `the plan fits the time (${p.usedMin} of ${p.budgetMin})`)
const rank = { deep: 3, standard: 2, skim: 1, skip: 0 }
ok(rank[level(p, 'a1')!] >= rank[level(p, 'b1')!] && rank[level(p, 'b1')!] >= rank[level(p, 'c1')!], 'heavier units get more depth')
ok(rank[level(p, 'a1')!] > rank[level(p, 'c2')!], 'and clearly more than the lightest')

// Very little time: the light unit is left out, and said so.
const tight = run({ minutesPerDay: 30, examDate: '2027-01-09' })
ok(level(tight, 'c1') === 'skip' && level(tight, 'c2') === 'skip', 'very little time: the lightest unit is left out')
ok(level(tight, 'a1') !== 'skip', 'the heaviest unit stays')

// A unit worth no marks is left out however much time there is; a blank one counts as average.
const zero = run({ unitMarks: { A: 40, C: 0 }, minutesPerDay: 600 })
ok(level(zero, 'c1') === 'skip' && level(zero, 'b1') === 'deep', 'a unit with 0 marks is left out; one with no figure is still planned')

// Finished topics take no time; a weak or high-priority one outranks its neighbour.
const done = run({ topics: topics.map((t) => (t.id === 'a1' ? { ...t, done: true } : t)) })
ok(done.done.map((t) => t.id).join() === 'a1' && !done.topics.some((t) => t.id === 'a1') && done.days.every((d) => d.items.every((i) => i.topicId !== 'a1')), 'finished topics are listed apart and not scheduled')
const weak = run({ topics: [topic('x', 'B'), topic('y', 'B', { weak: true })], unitMarks: { B: 20 }, minutesPerDay: 20 })
ok(level(weak, 'y') !== 'skip' && rank[level(weak, 'y')!] > rank[level(weak, 'x')!], 'a topic you got wrong comes before its neighbour')

// The days: each within the daily time, everything chosen placed once in full.
ok(p.days.length === 5 && p.days.every((d) => d.items.reduce((n, i) => n + i.minutes, 0) <= 60), 'no day holds more than the daily time')
const placed = new Map<string, number>()
for (const d of p.days) for (const i of d.items) placed.set(i.topicId, (placed.get(i.topicId) ?? 0) + i.minutes)
ok(p.topics.filter((t) => t.level !== 'skip').every((t) => placed.get(t.id) === t.minutes), 'every chosen topic is on the days, for its full time')
ok(p.days[0].items[0].topicId.startsWith('a'), 'the most valuable unit comes first')

// Marks touched.
ok(tight.marks!.total === 70 && tight.marks!.covered < 70, 'it says how many marks the left-out work is worth')
ok(rescuePlan({ topics, unitMarks: {}, today: '2027-01-04', examDate: '2027-01-10', minutesPerDay: 60 }).marks === null, 'without unit marks no marks figure is claimed')

// Edges.
ok(run({ examDate: '2027-01-04' }).studyDays === 1 && run({ examDate: '2027-01-04' }).revisionDay === null, 'exam today: only today, no revision day')
ok(run({ examDate: '2027-01-03' }).studyDays === 0, 'a past date plans nothing')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
