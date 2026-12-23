// The one completion record: which hours of each course are done, whichever page ticked them.
import { coveredHrs, isCovered, markDone, markNotDone, hoursByDate, type CourseWatch, type Span } from '../../src/courseplanner/coverage'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`)

const none: CourseWatch = { base: 0, spans: [] }
const a = markDone(none, 0, 2, '2026-12-20')
eq(a.spans, [[0, 2, '2026-12-20']], 'ticking a block records its hours and the day')
ok(isCovered(a, 0, 2) && isCovered(a, 0.5, 1.5) && !isCovered(a, 1, 3), 'a part of it is done, more than it is not')
const b = markDone(a, 1, 3, '2026-12-21')
eq(b.spans, [[0, 2, '2026-12-20'], [2, 3, '2026-12-21']], 'ticking an overlapping section adds only what was new')
ok(markDone(b, 0, 3, '2026-12-22') === b, 'ticking something already done changes nothing')
ok(Math.abs(coveredHrs(b, 0, 10) - 3) < 1e-9, 'three hours done in all')

const c = markNotDone(b, 0.5, 2.5)
eq(c.spans, [[0, 0.5, '2026-12-20'], [2.5, 3, '2026-12-21']], 'unticking takes out exactly those hours')

// hours the course was already at before this plan (doneHrs) count as done too
const d = markDone({ base: 4, spans: [] }, 3, 5, '2026-12-22')
eq(d, { base: 4, spans: [[4, 5, '2026-12-22']] }, 'hours below the starting point are not recorded twice')
const e = markNotDone(d, 1, 2)
eq([e.base, e.spans], [1, [[2, 4, ''], [4, 5, '2026-12-22']]], 'unticking inside the starting point keeps the rest done')

ok(isCovered({ base: 0, spans: [[0, 0.999, 'x'], [1.001, 2, 'x']] }, 0, 2), 'rounding slivers do not leave a block unticked')
ok(!isCovered(none, 1, 1), 'an empty range is not done')

const spans: Span[] = [[0, 2, '2026-12-20'], [1, 3, '2026-12-21'], [5, 6, ''], [6, 7, '2026-12-21']]
eq([...hoursByDate({ base: 0.5, spans })], [['2026-12-20', 2], ['2026-12-21', 2]], 'study time is counted once, on the day ticked; unknown days are not logged; moving the starting point later erases nothing')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
