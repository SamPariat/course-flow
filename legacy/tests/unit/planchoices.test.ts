// Course Planner's choices: syllabus only, trying other hours before saving them, weeks that start on Monday, paid counts.
import { setToday } from './fakeDate'
import { setSlice } from '../../src/store/store'
import { keepOnly } from '../../src/courseplanner/syllabusOnly'
import { advanceStartingPoints, applySectionTick, courseflowSummary, createDefaultState, planPreview, simulateEngineering, syllabusSaving, watchOf, weeksOf } from '../../src/courseplanner/CourseFlow'
import { coveredHrs } from '../../src/courseplanner/coverage'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const near = (a: number, b: number, t = 0.03) => Math.abs(a - b) < t

// Six one-hour lectures, of which 2, 3 and 5 are left out.
const g = { n: 6, at: (k: number) => k, pos: (h: number) => h }
const k = keepOnly(g, 6, [[1, 3], [4, 5]])
ok(k.hrs === 3 && k.lecs === 3, 'three lectures are left')
ok(JSON.stringify(k.pieces(0, 3)) === '[[0,1],[3,4],[5,6]]', `they are the right ones (${JSON.stringify(k.pieces(0, 3))})`)
ok(k.toKept(2) === 1 && k.toKept(3.5) === 1.5 && k.toKept(6) === 3, 'a place in the course maps to a place in what is left')
ok(k.geo.at(2) === 2 && k.geo.pos(1.5) === 1.5, 'lecture ends are kept')

setToday(2026, 12, 22)
const base = createDefaultState() as any
base.settings.engStartDate = '2026-12-22'
const only = (s: any, id: string, on = true) => ({ ...s, engLibrary: s.engLibrary.map((p: any) => (p.id === id ? { ...p, syllabusOnly: on } : p)) })
const daa = only(base, 'ab_dsa_algo')
const [a, b] = [simulateEngineering(base), simulateEngineering(daa)]
const save = syllabusSaving(base, 'ab_dsa_algo')
ok(save.hrs > 40 && near(a.totalWatchHrs - b.totalWatchHrs, save.hrs), `DAA syllabus only takes ${save.hrs.toFixed(1)} h off the plan`)
ok(save.days > 0, `and ${save.days} days`)
const items = b.days.flatMap((d: any) => d.items.filter((x: any) => x.id === 'ab_dsa_algo'))
const planned = items.reduce((n: number, x: any) => n + x.rawHrs, 0)
ok(near(planned, 80.91 - save.hrs, 0.1), `what is planned is the rest (${planned.toFixed(2)} h)`)
ok(items.every((x: any) => near(x.spans.reduce((n: number, [p, q]: number[]) => n + q - p, 0), x.rawHrs)), 'each day names just the stretches it plans')
ok(items.every((x: any) => x.lectureList.length > 0 && !/undefined|NaN/.test(x.rangeLabel)), 'with their lectures')
ok(simulateEngineering(only(base, 'se_nptel')).totalWatchHrs <= a.totalWatchHrs, 'a course that is all syllabus stays whole')

// Ticking a day ticks what it planned, and nothing it left out.
const first = items[0]
const ticked = applySectionTick(daa, 'ab_dsa_algo', items.slice(0, 6).flatMap((x: any) => x.spans), true, '2026-12-22')
const did = items.slice(0, 6).reduce((n: number, x: any) => n + x.rawHrs, 0)
ok(near(coveredHrs(watchOf(ticked, 'ab_dsa_algo'), 0, 80.91), did), 'lectures outside the syllabus are not marked watched')
const again = simulateEngineering(ticked)
ok(again.days[0].items.find((x: any) => x.id === 'ab_dsa_algo').checked && first.id === 'ab_dsa_algo', 'the day shows as done')
// Planning again from there goes on with the next syllabus lecture, and still claims nothing it left out.
const moved = { ...ticked, engLibrary: advanceStartingPoints(ticked) }
const after = simulateEngineering(moved)
ok(near(coveredHrs(watchOf(moved, 'ab_dsa_algo'), 0, 80.91), did), 'replanning keeps the watched hours true')
const nextUp = after.days[0].items.find((x: any) => x.id === 'ab_dsa_algo')
ok(nextUp.spans[0][0] >= items[5].spans.at(-1)[1] - 0.01, 'and starts at the next lecture')
ok(near(coveredHrs(watchOf(only(moved, 'ab_dsa_algo', false), 'ab_dsa_algo'), 0, 80.91), did), 'turning it off again loses nothing')

// Hours, tried before saving.
const exam = { ...base, engLibrary: base.engLibrary.map((p: any) => (p.id === 'se_nptel' ? { ...p, examDate: '2026-12-31' } : p)) }
const slow = planPreview(exam, 5)
const fast = planPreview(exam, 16)
ok(slow.missed.length === 1 && slow.missed[0].lateDays > 0, 'five hours a day misses the exam')
ok(fast.missed.length === 0 && fast.finish < slow.finish, 'sixteen meets it and ends sooner')
ok(exam.settings.engDailyHours === base.settings.engDailyHours, 'nothing is saved by looking')

// Weeks.
const weeks = weeksOf(a.days)
ok(weeks.length > 3 && weeks.slice(1).every((w: any) => new Date(`${w.days[0].iso}T12:00`).getDay() === 1), 'weeks start on Monday')
ok(weeks.reduce((n: number, w: any) => n + w.days.length, 0) === a.days.length, 'and hold every day once')

setSlice('coursePlan', () => daa)
const cf = courseflowSummary()
const it = cf.todayItems.find((x: any) => x.courseId === 'ab_dsa_algo') as any
ok(it.spans.length >= 1 && it.lectures.length > 0, 'the Dashboard gets the same stretches')

if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
