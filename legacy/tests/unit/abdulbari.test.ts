// Abdul Bari's Udemy course: the real lengths (owner's lecture list), and ticks made before them carried over.
import { setToday } from './fakeDate'
import { AB_UDEMY, OLD_COUNTS, OLD_MOVED } from '../../src/courseplanner/abUdemy'
import { applyVideoWatched, courseflowSummary, createDefaultState, exactAbdulBari, plannerCourses, plannerPlaylists, simulateEngineering, watchOf } from '../../src/courseplanner/CourseFlow'
import { isCovered } from '../../src/courseplanner/coverage'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const near = (a: number, b: number, by = 0.001) => Math.abs(a - b) < by
setToday(2026, 12, 22)
;(globalThis as any).window = (globalThis as any).window ?? { location: { hash: '' } }

const ID = 'ab_dsa_algo'
const all = AB_UDEMY.flatMap(([, l]) => l)
ok(all.length === 449 && all.reduce((n, l) => n + l[1], 0) === 274098, '449 lectures, 76:08:18 in all')
const ids = AB_UDEMY.flatMap(([, l], s) => l.map(([, , id], k) => `U${s + 1}-${id ?? k + 1}`))
ok(new Set(ids).size === 449, 'every lecture has an id of its own')
ok(OLD_COUNTS.reduce((n, c) => n + c, 0) === 383, 'the list before had 383')
const gone = Object.values(OLD_MOVED).filter((x) => !x.length).length
ok(gone === 11, `11 of them are not in the course (${gone})`)

const start = createDefaultState() as any
const videos = (s: any) => plannerPlaylists(s).find((p: any) => p.id === `plan:${ID}`)!.videos as any[]
const list = videos(start)
ok(list.length === 465 && list.filter((v) => v.id.startsWith('U')).length === 381, 'the plan holds lectures 1 to 381, then the 84 YouTube videos')
ok(list[1].title === '2. Introduction' && list[1].sec === 802 && !list[1].approx, 'with its own length, not an average')
ok(list[380].title === '381. Disjoint Subsets' && list[380].sec === 831, 'down to the last one')
const lib = start.engLibrary.find((p: any) => p.id === ID)
ok(near(lib.hrs, 80.91, 0.006) && lib.lecs === 465, `80.91 h in all (${lib.hrs})`)
const course = plannerCourses(start).find((c: any) => c.id === ID)!
ok(course.lectures.slice(0, 381).every((l: any, i: number) => near(l.to - l.from, list[i].sec / 3600)), 'each takes its real time in the plan')
ok(near(course.lectures[380].to, 204660 / 3600, 0.02), `the Udemy part is 56.85 h (${course.lectures[380].to.toFixed(2)})`)
const day = simulateEngineering(start).days.flatMap((d: any) => d.items).filter((i: any) => i.id === ID)
const edges = new Set(course.lectures.map((l: any) => l.to.toFixed(3)))
ok(day.length > 5 && day.every((i: any) => edges.has(i.endRaw.toFixed(3))), 'every planned day ends at the end of a lecture')
ok(/L1–L\d+/.test(day[0].rangeLabel), `and says which (${day[0].rangeLabel})`)

// A plan saved before. `old` gives where an old lecture was.
const SEC = AB_UDEMY.map(([, l]) => l.reduce((n, x) => n + x[1], 0))
const T = SEC.slice(0, 22).reduce((n, x) => n + x, 0)
const at = (section: number, k: number) => {
  const before = SEC.slice(0, section - 1).reduce((n, x) => n + x, 0)
  return ((before + (SEC[section - 1] * k) / OLD_COUNTS[section - 1]) / T) * 66.67
}
const saved = (spans: Record<string, string>, base = 0) => {
  const s = JSON.parse(JSON.stringify(start)); delete s.abExact
  s.engLibrary.forEach((p: any) => { if (p.id === ID) Object.assign(p, { hrs: 90.73, lecs: 478, doneHrs: base }) })
  s.watched = { os_full: { '0:1': '2026-12-20' }, [ID]: spans }
  return s
}
const done = (s: any) => videos(s).filter((v) => v.done).map((v) => v.title.replace(/^(\d+)\. .*/, '$1')).join()
const one = exactAbdulBari(saved({ [`${at(5, 0)}:${at(5, 1)}`]: '2026-12-20' }))
ok(done(one) === '46', `a ticked lecture is still the one ticked (${done(one)})`)
ok(JSON.stringify(one.watched.os_full) === '{"0:1":"2026-12-20"}' && Object.values(one.watched[ID]).join() === '2026-12-20', 'on its day, and other courses are not touched')
ok(one.abExact === true && exactAbdulBari(one) === one, 'it is done once')
ok(near(one.engLibrary.find((p: any) => p.id === ID).hrs, 80.91, 0.006), 'the saved course gets its real hours')
const first = exactAbdulBari(saved({ [`${at(1, 0)}:${at(2, 12)}`]: '2026-12-20' }))
ok(done(first) === Array.from({ length: 14 }, (_, i) => i + 1).join(), `a run from the start stays a run, without the two that do not exist (${done(first)})`)
ok(Object.keys(first.watched[ID]).length === 1, 'in one piece')
const over = exactAbdulBari(saved({ [`${at(16, 0)}:${at(16, 6)}`]: '2026-12-20' }))
ok(done(over) === '300,301,302,303,304,305,306', `a tick that runs over a new lecture covers it (${done(over)})`)
const avl = exactAbdulBari(saved({ [`${at(17, 3)}:${at(17, 4)}`]: '2026-12-20' }))
ok(done(avl) === '316', `a lecture that moved is followed (${done(avl)})`)
const none = exactAbdulBari(saved({ [`${at(22, 8)}:${at(22, 15)}`]: '2026-12-20' }))
ok(done(none) === '', 'lectures that are not in the course tick nothing else')
const tube = exactAbdulBari(saved({ [`${66.67 + (24.06 * 3) / 84}:${66.67 + (24.06 * 5) / 84}`]: '2026-12-21' }))
ok(videos(tube).filter((v) => v.done).map((v) => v.id).join() === 'Y4,Y5', 'YouTube ticks stay on their videos')
const based = exactAbdulBari(saved({}, at(4, 7)))
const w = watchOf(based, ID)
ok(videos(based).slice(0, 45).every((v) => v.done) && !videos(based)[45].done && isCovered(w, 0, course.lectures[44].to), 'a starting point moves with its lecture')
const whole = exactAbdulBari(saved({ '0:90.73': '2026-12-21' }))
ok(videos(whole).filter((v) => !v.done).map((v) => v.id).join() === '', `everything done stays everything done (${videos(whole).filter((v) => !v.done).map((v) => v.id)})`)
const skip = saved({ '0:1': '2026-12-20' }); skip.abToggles.skipBasics = true
ok(videos(exactAbdulBari(skip))[0].title.startsWith('39.') && videos(exactAbdulBari(skip))[0].done, 'also with the basics skipped')
const later = applyVideoWatched(one, `plan:${ID}`, { id: 'U5-2' } as any, true, '2026-12-22')
ok(done(later) === '46,47', 'and ticking goes on from there')
void courseflowSummary
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
