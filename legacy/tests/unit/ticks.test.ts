// One tick counts everywhere: the Engineering timeline, the Sections tab and the study log read the same record.
import { setToday } from './fakeDate'
import {
  advanceStartingPoints, applyBlockTick, applySectionTick, buildSectionPlanInputs, courseflowSummary, createDefaultState, migrateTicks, sectionsToday, simulateEngineering, watchOf,
} from '../../src/courseplanner/CourseFlow'
import { isSectionDone, sectionKey } from '../../src/courseplanner/sections'
import { hoursByDate, isCovered } from '../../src/courseplanner/coverage'
import { merge3 } from '../../src/lib/merge'
import { setSlice } from '../../src/store/store'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2026, 12, 22)
const TODAY = '2026-12-22'

type State = ReturnType<typeof createDefaultState>
const items = (s: State, id: string) => simulateEngineering(s).days.flatMap((d: any) => d.items.filter((i: any) => i.id === id).map((i: any) => ({ ...i, iso: d.iso, day: d })))
const course = (s: State, id: string) => buildSectionPlanInputs(s).courses.find((c: any) => c.id === id)!
const done = (s: State, id: string, secId: string) => {
  const sec = course(s, id).sections.find((x: any) => x.id === secId)!
  return isSectionDone(sec, sectionKey(id, secId), s.sectionPlan as any)
}

const start = createDefaultState()
const courses = buildSectionPlanInputs(start).courses
ok(courses.length > 0 && courses.every((c: any) => c.sections.some((x: any) => x.spans?.length)), 'every course has sections tied to its lectures')

// the second section with lectures of the first course: tick it in Sections
const id = courses[0].id
const sec = courses[0].sections.filter((x: any) => x.spans?.length)[1]
const inside = (s: State) => items(s, id).filter((i: any) => sec.spans!.some(([a, b]: number[]) => i.startRaw >= a - 0.02 && i.endRaw <= b + 0.02))
const overlapping = (s: State) => items(s, id).filter((i: any) => sec.spans!.some(([a, b]: number[]) => i.startRaw < b - 0.02 && i.endRaw > a + 0.02))

const ticked = applySectionTick(start, id, sec.spans!, true, TODAY)
ok(done(ticked, id, sec.id), 'the ticked section is done')
ok(inside(ticked).every((i: any) => i.checked), `Engineering shows its ${inside(ticked).length} blocks inside the section as done`)
ok(items(ticked, id).filter((i: any) => !overlapping(ticked).some((o: any) => o.iso === i.iso)).every((i: any) => !i.checked), 'and no other block')

const unticked = applySectionTick(ticked, id, sec.spans!, false, TODAY)
ok(!done(unticked, id, sec.id) && items(unticked, id).every((i: any) => !i.checked), 'unticking it undoes both')

// tick in Engineering every block that touches the section: the section is then done
let s: State = start
for (const i of overlapping(start)) s = applyBlockTick(s, i.iso, id, true, TODAY)
ok(overlapping(s).every((i: any) => i.checked) && done(s, id, sec.id), 'ticking its blocks in Engineering marks the section done')
const first = overlapping(s)[0]
s = applyBlockTick(s, first.iso, id, false, TODAY)
ok(!items(s, id).find((i: any) => i.iso === first.iso)!.checked && !done(s, id, sec.id), 'unticking one of those blocks reopens the section')

// study time: logged once, on the day of the block, never in the future
let t = applyBlockTick(start, items(start, id)[0].iso, id, true, TODAY)
const before = [...hoursByDate(watchOf(t, id))]
t = applySectionTick(t, id, courses[0].sections.filter((x: any) => x.spans?.length)[0].spans!, true, TODAY)
const total = [...hoursByDate(watchOf(t, id))].reduce((n, [, h]) => n + h, 0)
ok(before.length === 1 && before[0][0] === '2026-12-15', `a block ticked late is logged on its own day (${before[0]?.[0]})`)
ok([...hoursByDate(watchOf(t, id))].every(([d]) => d <= TODAY), 'nothing is logged in the future')
const union = watchOf(t, id).spans.reduce((n, [a, b]) => n + (b - a), 0)
ok(Math.abs(total - union) < 1e-6, 'the same hours ticked twice are logged once')
ok([...hoursByDate(watchOf(applyBlockTick(start, items(start, id).at(-1)!.iso, id, true, TODAY), id))][0][0] === TODAY, 'a future block ticked today is logged today')

// ticks saved by the earlier version are carried over
const old: any = { ...start, watched: undefined, engItemChecks: { '2026-12-15': { [id]: true } }, sectionPlan: { ...start.sectionPlan, done: { [sectionKey(id, sec.id)]: true } } }
const moved = migrateTicks(old)
ok(items(moved, id)[0].checked && done(moved, id, sec.id), 'earlier block ticks and section ticks are kept')
ok(moved.engItemChecks === old.engItemChecks, 'the old ticks are left in place (an older copy of the app can still read them)')
ok(sec.spans!.every(([a, b]: number[]) => isCovered(watchOf(moved, id), a, b)), 'recorded in the one completion record')
ok(migrateTicks(moved) === moved, 'carrying over happens once')

// two devices tick different things in the same course: the merged plan keeps both
const base = applySectionTick(start, id, [[0, 0.5]], true, TODAY)
const phone = applySectionTick(base, id, [[2, 3]], true, TODAY)
const laptop = applySectionTick(applySectionTick(base, id, [[5, 6]], true, TODAY), id, [[0, 0.5]], false, TODAY)
const both = merge3(base, phone, laptop)!
ok(isCovered(watchOf(both, id), 2, 3) && isCovered(watchOf(both, id), 5, 6) && !isCovered(watchOf(both, id), 0, 0.5), 'two devices: both ticks and the untick survive the merge')

// rebuilding the schedule from what is done never counts skipped lectures as watched
const blocks = items(start, id)
const ahead = applyBlockTick(start, blocks[2].iso, id, true, TODAY)
const lib = (s: State) => s.engLibrary.find((p: any) => p.id === id)!.doneHrs
ok(advanceStartingPoints(ahead).find((p: any) => p.id === id)!.doneHrs === lib(start), 'a block ticked ahead does not move the starting point past the skipped ones')
const run = applyBlockTick(applyBlockTick(start, blocks[0].iso, id, true, TODAY), blocks[1].iso, id, true, TODAY)
ok(Math.abs(advanceStartingPoints(run).find((p: any) => p.id === id)!.doneHrs - blocks[1].endRaw) < 0.04, 'blocks done in order do move it')

// Today can follow the section plan instead of the lecture timeline
const bySec = { ...start, settings: { ...start.settings, planBy: 'sections' } } as State
const list = sectionsToday(bySec)
ok(list.length > 0 && list.every((x: any) => x.title && x.hours > 0 && !x.done), `the section plan has ${list.length} things for today`)
const lecture = list.find((x: any) => x.spans?.length)!
const after = applySectionTick(bySec, lecture.courseId, lecture.spans, true, TODAY)
const again = sectionsToday(after)
ok(again.map((x: any) => x.key).join() === list.map((x: any) => x.key).join(), 'ticking one does not reshuffle today')
ok(again.find((x: any) => x.key === lecture.key)!.done, 'the ticked one stays in the list, ticked')
const noLecture = { key: `${list[0].courseId}:x`, ...list[0] }
const manual = { ...bySec, sectionPlan: { ...bySec.sectionPlan, done: { [noLecture.key]: true }, doneOn: { [noLecture.key]: TODAY } } } as State
if (!noLecture.spans?.length) ok(sectionsToday(manual).find((x: any) => x.key === noLecture.key)?.done === true, 'a section without lectures ticked today stays too')
const tomorrowView = sectionsToday(applySectionTick(bySec, lecture.courseId, lecture.spans, true, '2026-12-21'))
ok(!tomorrowView.some((x: any) => x.key === lecture.key), 'a section finished on an earlier day is not planned again')

setSlice('coursePlan', () => after)
const digest = courseflowSummary()
ok(digest.todayItems.map((x: any) => x.title).join('|') === again.map((x: any) => x.title).join('|'), 'the dashboard shows the same list for today')
ok(digest.todayItems.filter((x: any) => x.done).length === 1 && digest.missedDays === 0, 'with the tick, and no "missed days" from the other plan')
ok(digest.days[TODAY] === (again.every((x: any) => x.done) ? 'done' : 'partial'), 'today is marked part done on the calendar')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
