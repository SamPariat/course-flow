// One study record: the streak, time counted once, a study day that ends at 4 am, a forgotten timer, and exam risk.
import { advance, setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import { finishTimer, startTimer, elapsedMs } from '../../src/store/timer'
import { studyStreak } from '../../src/lib/analytics'
import { setDayEnd, todayKey, dateKeyOfIso } from '../../src/lib/dates'
import { fmtH } from '../../src/lib/duration'
import { awaySince, noteActivity } from '../../src/lib/idle'
import { reminderBody } from '../../src/lib/reminder'
import { courseflowSummary, createDefaultState, reconcileStudyLog, saveExamOrder, saveTicks } from '../../src/courseplanner/CourseFlow'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const mem = new Map<string, string>()
;(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }
const total = () => getState().sessions.reduce((n, s) => n + s.minutes, 0)
const streak = () => studyStreak(getState().activity, getState().sessions)

// A2
setToday(2026, 12, 22)
startTimer({ label: 'Study', subjectId: 'daa' }); advance(60); finishTimer()
ok(streak() === 1, `an hour with the timer keeps the streak going (${streak()})`)
setSlice('sessions', () => []); setSlice('activity', () => [])
ok(streak() === 0, 'and without study there is none')

// A3
const plan = createDefaultState() as any
plan.settings.engStartDate = '2026-12-22'
setSlice('coursePlan', () => plan)
const block = () => courseflowSummary().todayItems.find((x: any) => x.courseId === 'ab_dsa_algo') as any
const b = block()
ok(!!b && b.spans.length === 1, 'today’s block says which course and hours it is')
saveTicks(b.courseId, b.spans, true)
const alone = total()
ok(alone > 40 && alone < 80 && streak() === 1, `a tick alone counts its length (${alone} min) and keeps the streak (${streak()})`)
saveTicks(b.courseId, b.spans, false)
ok(total() === 0, 'unticking takes it back')
startTimer({ label: 'DAA', subjectId: 'daa' }); advance(60); finishTimer()
reconcileStudyLog(getState().coursePlan)
saveTicks(b.courseId, b.spans, true)
ok(total() === Math.max(60, alone), `timed for an hour and then ticked: ${total()} min, not ${60 + alone}`)
const undo = saveTicks(b.courseId, b.spans, false)
undo()
ok(block().done === true, 'and a tick can be undone')
setSlice('sessions', () => []); setSlice('prefs', (p) => ({ ...p, recordFrom: '2026-12-30' }))
setSlice('sessions', () => [{ id: 't1', subjectId: 'daa', date: '2026-12-22', minutes: 60, source: 'timer', createdAt: '' } as any])
reconcileStudyLog(getState().coursePlan)
ok(total() === 60 + alone, 'days from before this change keep the time they had')

// A6
setToday(2026, 12, 23); advance(-(8 * 60 + 15)) // 00:45
ok(todayKey() === '2026-12-22', 'at 00:45 it is still the evening before')
ok(dateKeyOfIso(new Date().toISOString()) === '2026-12-22', 'and what you do then counts for it')
setDayEnd(0)
ok(todayKey() === '2026-12-23', 'unless you set the day to end at midnight')
setDayEnd(4)

// A5
setToday(2026, 12, 23)
setSlice('sessions', () => []); setSlice('timer', () => null)
startTimer({ label: 'Study' }); noteActivity(); advance(50); noteActivity()
ok(awaySince() === undefined, 'active: nothing to ask')
advance(9 * 60 + 10); noteActivity()
const since = awaySince()
ok(since !== undefined && Math.round(elapsedMs(getState().timer!, since) / 60000) === 50, `after a night away it offers the 50 minutes up to then (${since && Math.round(elapsedMs(getState().timer!, since) / 60000)})`)

// A7
ok(reminderBody({ left: 5, minutes: 320, next: 'Waterfall Derivatives' }, {}, '2026-12-23') === '5 lectures left today, 5 h 20 min. Next: Waterfall Derivatives.', reminderBody({ left: 5, minutes: 320, next: 'Waterfall Derivatives' }, {}, '2026-12-23'))
ok(reminderBody(undefined, {}, '2026-12-23') === 'Time to study.', 'with no plan it still reminds you')

// A8
setToday(2026, 12, 22)
setSlice('coursePlan', () => ({ ...createDefaultState(), settings: { ...createDefaultState().settings, engStartDate: '2026-12-22' }, engLibrary: createDefaultState().engLibrary.map((p: any) => (p.id === 'se_nptel' ? { ...p, examDate: '2026-12-31' } : p)) } as any))
let s = courseflowSummary() as any
ok(s.examRisk.length === 1 && s.examRisk[0].lateDays > 0 && s.examFix === 'all', `the digest names the course that ends after its exam (${JSON.stringify(s.examRisk)}, ${s.examFix})`)
const back = saveExamOrder()
s = courseflowSummary() as any
ok(s.examRisk.length === 0, 'and studying the earliest exam first fixes it')
back()
ok((courseflowSummary() as any).examRisk.length === 1, 'which can be undone')

// X4
ok([0, 45, 60, 82, 600, 13320].map((m) => fmtH(m)).join('|') === '0 h|45 min|1 h|1 h 22 min|10 h|222 h', [0, 45, 60, 82, 600, 13320].map((m) => fmtH(m)).join('|'))
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
