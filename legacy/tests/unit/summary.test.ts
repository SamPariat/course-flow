// The dashboard's figures come from the planner's own schedule: the hidden Web Dev track must not be in them.
import { setToday } from './fakeDate'
import { courseflowSummary, createDefaultState } from '../../src/courseplanner/CourseFlow'
import { setSlice } from '../../src/store/store'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

setToday(2026, 12, 22)
const s = courseflowSummary()
const eng = s.tracks.find((t) => t.name === 'Engineering')!
ok(!s.tracks.some((t) => t.name === 'Web Dev'), 'no Web Dev track while it is hidden')
ok(!s.todayItems.some((i) => i.track === 'Web Dev'), 'no Web Dev blocks for today')
ok(Math.abs(s.totalHrs - eng.hrs) < 1e-6, `total hours are the planner's (${s.totalHrs.toFixed(1)} vs ${eng.hrs.toFixed(1)})`)
ok(s.missedDays <= 7, `missed days count only the planner's days (${s.missedDays} since 15 December)`)

// This week, day by day (22 December 2026 is a Tuesday).
const week = Object.keys(s.week ?? {}).sort()
ok(week.join() === '2026-12-21,2026-12-22,2026-12-23,2026-12-24,2026-12-25,2026-12-26,2026-12-27', `the week runs Monday to Sunday (${week.join()})`)
const key = (x: { title: string; detail: string; hrs: number }) => `${x.title}|${x.detail}|${x.hrs.toFixed(3)}`
ok((s.week?.[s.today] ?? []).map(key).join() === s.todayItems.map(key).join(), "today's column is today's list")
ok(Object.values(s.week ?? {}).flat().every((x) => !!x.title && x.hrs > 0 && typeof x.done === 'boolean'), 'every planned block has a name, a length and a tick state')
ok(week.filter((d) => d > s.today).some((d) => (s.week?.[d]?.length ?? 0) > 0), 'later days of the week show their lectures')

// Planning by section: the week follows the section plan, which has nothing for days already gone.
const base = createDefaultState()
setSlice('coursePlan', () => ({ ...base, settings: { ...base.settings, planBy: 'sections' } }))
const bySec = courseflowSummary()
ok(bySec.planBy === 'sections' && bySec.todayItems.length > 0, 'the section plan has work today')
ok((bySec.week[bySec.today] ?? []).map(key).join() === bySec.todayItems.map(key).join(), "by section, today's column is today's list")
ok((bySec.week['2026-12-21'] ?? []).length === 0, 'by section, yesterday is empty')
ok(Object.keys(bySec.week).filter((d) => d > bySec.today).every((d) => bySec.week[d].every((x) => !!x.title && x.hrs > 0 && !x.done)), 'later days list sections not yet done')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
