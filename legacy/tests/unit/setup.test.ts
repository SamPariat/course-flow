// A new user chooses courses, a start date and hours: nothing is preloaded and nobody starts behind.
import { setToday } from './fakeDate'
import { applySetup, courseflowSummary, loadSavedState, simulateEngineering } from '../../src/courseplanner/CourseFlow'
import { setSlice } from '../../src/store/store'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2027, 3, 10) // well after the example plan's fixed start date
;(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} } // an empty browser

const fresh = loadSavedState().state
ok(fresh.needsSetup === true, 'a browser with no saved plan is asked to set one up')
const before = courseflowSummary()
ok(!before.active && !before.todayItems.length && !before.missedDays, 'until then the dashboard shows no courses, no lectures and no missed days')

const mine = applySetup(fresh, { courseIds: ['cn_full', 'os_full'], startDate: '2027-03-10', hours: 2, exams: { cn_full: '2027-05-01' } })
ok(mine.needsSetup === undefined, 'setup is finished')
ok(mine.engLibrary.filter((c: any) => c.active).map((c: any) => c.id).sort().join() === 'cn_full,os_full', 'only the chosen courses are on')
ok(mine.engLibrary.find((c: any) => c.id === 'cn_full')!.examDate === '2027-05-01', 'with their exam date')
const plan = simulateEngineering(mine)
ok(plan.days[0].iso === '2027-03-10' && plan.days[0].usedHrs <= 2.6, `the first day is the chosen one, at about 2 hours (${plan.days[0].iso}, ${plan.days[0].usedHrs.toFixed(1)} h)`)

setSlice('coursePlan', () => mine)
const after = courseflowSummary()
ok(after.active && after.todayItems.length > 0 && after.missedDays === 0, 'today has lectures and nothing is missed')
ok(loadSavedState().state.needsSetup === undefined, 'and setup is not asked again')

const example = applySetup(fresh, { startDate: '2027-03-10' })
ok(example.engLibrary.filter((c: any) => c.active).length === fresh.engLibrary.filter((c: any) => c.active).length && simulateEngineering(example).days[0].iso === '2027-03-10',
  'the example plan keeps its courses and starts on the day asked')

// a plan saved before this existed is never asked
const { needsSetup: _gone, ...old } = fresh as any
setSlice('coursePlan', () => old)
ok(!loadSavedState().state.needsSetup, 'an existing plan goes straight in')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
