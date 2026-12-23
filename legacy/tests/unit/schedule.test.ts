import { simulate, endFor, daysBetween, type SchedItem } from '../../src/lib/schedule'
import type { Availability, SchedulePrefs } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const av = (o: Partial<Availability> = {}): Availability => ({ weekdayMin: [120, 120, 120, 120, 120, 120, 120], sessionMin: 60, bufferDays: 0, ...o })
const prefs = (o: Partial<SchedulePrefs> = {}): SchedulePrefs => ({ alternateSubjects: true, respectDependencies: true, priorityFirst: true, difficultyOrder: 'none', revision: { enabled: false, intervals: [1, 7], sharePct: 20 }, ...o })
const item = (key: string, min: number, o: Partial<SchedItem> = {}): SchedItem => ({ key, kind: 'reading', title: key, subjectId: 'os', topicId: key, remainingMin: min, totalMin: min, order: 0, priority: 1, depsKeys: [], ...o })
const T = '2027-01-01'

ok(endFor('2027-01-01', 30) === '2027-01-30', 'inclusive end: 30 days from Jan 1 is Jan 30')
ok(daysBetween('2027-01-01', '2027-01-30') === 30, 'inclusive day count')
ok(endFor('2027-12-01', 365) === '2028-11-29', '365-day plan end (leap year)')

// 1. Feasible, spread in proportion to capacity
let items = Array.from({ length: 10 }, (_, i) => item('t' + i, 60, { order: i }))
let r = simulate({ items, from: T, end: endFor(T, 10), availability: av(), prefs: prefs(), today: T })
ok(r.feasibility.feasible, 'feasible when capacity is enough')
ok(r.feasibility.totalMin === 600 && r.feasibility.availableMin === 1200, 'workload 600, capacity 1200')
ok(r.sessions.every((s) => s.minutes <= 60), 'sessions never longer than the session length')
const perDay = (res: typeof r) => { const m: Record<string, number> = {}; res.sessions.forEach((s) => (m[s.date] = (m[s.date] ?? 0) + s.minutes)); return m }
let pd = perDay(r)
ok(Object.values(pd).every((v) => v <= 120), 'no day over its availability')
ok(Object.keys(pd).length >= 9, `spread over the period, not front-loaded (${Object.keys(pd).length} days used)`)
ok(r.feasibility.expectedEnd! <= endFor(T, 10), 'finishes by the deadline')

// 2. Different weekdays: weekends off (Jan 2 2027 is a Saturday)
r = simulate({ items, from: T, end: endFor(T, 14), availability: av({ weekdayMin: [0, 120, 120, 120, 120, 120, 0] }), prefs: prefs(), today: T })
ok(!r.sessions.some((s) => ['2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10'].includes(s.date)), 'nothing on weekly rest days')

// 3. Infeasible deadline: shortage, later expected end, suggestion
items = Array.from({ length: 20 }, (_, i) => item('x' + i, 100, { order: i }))
r = simulate({ items, from: T, end: endFor(T, 10), availability: av(), prefs: prefs(), today: T })
ok(!r.feasibility.feasible, 'unrealistic deadline is reported, not hidden')
ok(r.feasibility.shortageMin === 800, `shortage 800 min (got ${r.feasibility.shortageMin})`)
ok(r.feasibility.expectedEnd! > endFor(T, 10), `expected end after the deadline (${r.feasibility.expectedEnd})`)
ok(r.feasibility.suggestion?.days === 17, `suggests 17 days (got ${r.feasibility.suggestion?.days})`)
ok(r.feasibility.suggestion?.extraPerDayMin === 80, `or 80 more minutes a day (got ${r.feasibility.suggestion?.extraPerDayMin})`)
pd = perDay(r)
ok(Object.values(pd).every((v) => v <= 120), 'still never over a day\'s availability')
ok(r.sessions.reduce((n, s) => n + s.minutes, 0) === 2000, 'all workload placed, once')

// 4. Dependencies: B (earlier in syllabus) depends on A
r = simulate({ items: [item('B', 120, { order: 0, depsKeys: ['A'] }), item('A', 120, { order: 1 })], from: T, end: endFor(T, 10), availability: av(), prefs: prefs({ alternateSubjects: false }), today: T })
const lastA = Math.max(...r.sessions.filter((s) => s.key === 'A').map((s) => +new Date(s.date)))
const firstB = Math.min(...r.sessions.filter((s) => s.key === 'B').map((s) => +new Date(s.date)))
const idxA = Math.max(...r.sessions.map((s, i) => (s.key === 'A' ? i : -1)))
const idxB = r.sessions.findIndex((s) => s.key === 'B')
ok(lastA <= firstB && idxA < idxB, 'prerequisite fully scheduled before the dependent topic')
r = simulate({ items: [item('P', 60, { depsKeys: ['Q'] }), item('Q', 60, { order: 1, depsKeys: ['P'] })], from: T, end: endFor(T, 5), availability: av(), prefs: prefs(), today: T })
ok(r.feasibility.depsOverridden && r.sessions.length >= 2, 'a prerequisite loop is broken and reported')

// 5. Alternating subjects
r = simulate({ items: [item('a1', 60, { subjectId: 'os' }), item('a2', 60, { subjectId: 'os', order: 1 }), item('b1', 60, { subjectId: 'cn', order: 2 }), item('b2', 60, { subjectId: 'cn', order: 3 })], from: T, end: endFor(T, 2), availability: av(), prefs: prefs(), today: T })
ok(r.sessions[0].subjectId !== r.sessions[1].subjectId, 'alternates subjects')

// 6. Buffer days kept free
items = Array.from({ length: 5 }, (_, i) => item('b' + i, 60, { order: i }))
r = simulate({ items, from: T, end: endFor(T, 10), availability: av({ bufferDays: 2 }), prefs: prefs(), today: T })
ok(!r.sessions.some((s) => s.date >= '2027-01-09'), 'last two study days kept as buffer')
ok(r.feasibility.bufferDays === 2, 'buffer reported')

// 7. Breaks and pauses
r = simulate({ items, from: T, end: endFor(T, 10), availability: av(), prefs: prefs(), today: T, breaks: [{ id: 'b', start: '2027-01-03', end: '2027-01-04', mode: 'extend', createdAt: '' }], pauses: [{ id: 'p', start: '2027-01-06', end: '2027-01-06' }] })
ok(!r.sessions.some((s) => ['2027-01-03', '2027-01-04', '2027-01-06'].includes(s.date)), 'nothing on break or paused days')
ok(r.days.find((d) => d.date === '2027-01-03')?.state === 'break' && r.days.find((d) => d.date === '2027-01-06')?.state === 'paused', 'break and pause marked on the calendar')

// 8. Compensated break: same deadline, extra time on other days, flagged
r = simulate({ items: Array.from({ length: 10 }, (_, i) => item('c' + i, 100, { order: i })), from: T, end: endFor(T, 10), availability: av({ maxDailyMin: 240 }), prefs: prefs(), today: T, breaks: [{ id: 'b', start: '2027-01-02', end: '2027-01-02', mode: 'compensate', createdAt: '' }] })
ok(r.feasibility.extraDays > 0 && r.feasibility.feasible, 'compensated break adds flagged extra time and keeps the deadline')

// 9. Daily maximum
r = simulate({ items, from: T, end: endFor(T, 3), availability: av({ weekdayMin: [300, 300, 300, 300, 300, 300, 300], maxDailyMin: 90 }), prefs: prefs(), today: T })
ok(Object.values(perDay(r)).every((v) => v <= 90), 'daily maximum respected')

// 10. Revision sessions
r = simulate({ items: [item('R', 60)], from: T, end: endFor(T, 15), availability: av(), prefs: prefs({ revision: { enabled: true, intervals: [1, 7], sharePct: 25 } }), today: T })
const revs = r.sessions.filter((s) => s.kind === 'revision')
const done = r.sessions.find((s) => s.key === 'R')!.date
ok(revs.length === 2 && revs[0].date >= '2027-01-02' && revs[1].date >= '2027-01-08' && revs[0].minutes === 15, `revision after 1 and 7 days, 25% each (${revs.map((x) => x.date + ' ' + x.minutes).join(', ')}; studied ${done})`)

// 11. Reserved time and splitting
r = simulate({ items: [item('S', 150)], from: T, end: endFor(T, 5), availability: av(), prefs: prefs(), today: T, reserved: { '2027-01-01': 120 } })
ok(!r.sessions.some((s) => s.date === '2027-01-01'), 'time taken by kept tasks is not double-booked')
ok(r.sessions.length === 3 && r.sessions.every((s, i) => s.part[0] === i + 1 && s.part[1] === 3), 'long item split into numbered parts')

// 12. Start in the past: scheduling begins today
r = simulate({ items: [item('Z', 60)], from: '2026-12-20', end: '2027-01-10', availability: av(), prefs: prefs(), today: T })
ok(r.sessions.every((s) => s.date >= T), 'nothing scheduled before today')

// 13. Priority first
r = simulate({ items: [item('low', 60, { priority: 0 }), item('high', 60, { order: 1, priority: 2 })], from: T, end: endFor(T, 1), availability: av(), prefs: prefs({ alternateSubjects: false }), today: T })
ok(r.sessions[0].key === 'high', 'high priority first')

// 14. No availability at all
r = simulate({ items: [item('N', 60)], from: T, end: endFor(T, 5), availability: av({ weekdayMin: [0, 0, 0, 0, 0, 0, 0] }), prefs: prefs(), today: T })
ok(r.feasibility.unplacedMin === 60 && !r.feasibility.feasible && r.days.length === 5, 'no availability: reported as unplaced, no endless calendar')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
