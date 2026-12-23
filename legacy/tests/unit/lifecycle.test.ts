import { setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import { importSyllabus } from '../../src/store/actions'
import * as P from '../../src/store/planActions'
import { currentTasks, overdueTasks, planTotals, performance, dayFigures, isPausedOn } from '../../src/lib/planStats'
import { workItems } from '../../src/lib/workload'
import type { Unit } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

// Two subjects with simple syllabi: 6 topics of 60 min each in OS (the second depends on the first), 4 in CN.
const unit = (sid: string, n: number): Unit[] => [{ id: `${sid}-u1`, label: 'Unit 1', title: 'U', origin: 'manual', topics: Array.from({ length: n }, (_, i) => ({ id: `${sid}-t${i}`, title: `${sid} topic ${i}`, subtopics: [], origin: 'manual' as const })) }]
importSyllabus('os', unit('os', 6), { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
importSyllabus('cn', unit('cn', 4), { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
setSlice('topicMeta', (m) => {
  const n = { ...m }
  for (const k of Object.keys(n)) n[k] = { ...n[k], estimates: [{ min: 60, at: '', why: 'test' }] }
  n['os-t1'] = { ...n['os-t1'], dependsOn: ['os-t5'] }
  return n
})
ok(workItems(getState()).length === 10, 'ten workload items')

const av = { weekdayMin: [0, 120, 120, 120, 120, 120, 0], sessionMin: 60, bufferDays: 1 }
const prefs = { ...P.DEFAULT_SCHEDULE_PREFS }
const cfg = (name: string, subjects: Record<string, 'all'>): P.PlanConfig => ({ name, scope: { subjects, kinds: ['reading', 'lecture', 'practice', 'revision', 'custom'] }, start: today(), durationDays: 14, availability: av, prefs })

// Create
const sim = P.simulateNewPlan(getState(), cfg('A', { os: 'all' }))
ok(sim.feasibility.feasible && sim.feasibility.totalMin === 360, `plan A fits: 6 h (${sim.feasibility.totalMin})`)
ok(getState().plans.length === 0 && getState().planTasks.length === 0, 'preview writes nothing')
const a = P.createPlan(cfg('A', { os: 'all' }))
const b = P.createPlan(cfg('B', { cn: 'all' }))
let s = getState()
const pa = () => getState().plans.find((p) => p.id === a)!
const pb = () => getState().plans.find((p) => p.id === b)!
ok(pa().originalEnd === '2027-01-17', `inclusive end: 14 days from Jan 4 is Jan 17 (${pa().originalEnd})`)
const tA = currentTasks(pa(), s.planTasks)
ok(tA.length === 6 && tA.every((t) => t.planId === a), 'plan A has its six sessions')
ok(!tA.some((t) => ['2027-01-09', '2027-01-10'].includes(t.date)), 'no study on weekly rest days')
ok(!tA.some((t) => t.date === '2027-01-15'), 'buffer day (last study day) kept free')
const t5 = tA.find((t) => t.topicId === 'os-t5')!
const t1 = tA.find((t) => t.topicId === 'os-t1')!
ok(t5.date < t1.date || (t5.date === t1.date && tA.indexOf(t5) < tA.indexOf(t1)), 'prerequisite topic 5 before topic 1')

// Complete and partial
const first = currentTasks(pa(), getState().planTasks).sort((x, y) => (x.date < y.date ? -1 : 1))[0]
P.completeTask(first.id)
ok(planTotals(pa(), getState().planTasks).doneMin === 60, 'completing a task adds its estimated workload')
ok(getState().progress[first.topicId!]?.status === 'completed', 'topic marked completed from the plan')
ok(planTotals(pb(), getState().planTasks).doneMin === 0, 'plan B untouched by plan A')
const second = currentTasks(pa(), getState().planTasks).filter((t) => t.status === 'pending').sort((x, y) => (x.date < y.date ? -1 : 1))[0]
P.recordTaskProgress(second.id, 30, { percent: 50 })
P.recordTaskProgress(second.id, 30, { percent: 50 })
ok(planTotals(pa(), getState().planTasks).doneMin === 90 && getState().itemProgress[second.itemKey!].doneMin === 30, 'partial 50% counted once even when saved twice')

// Missed day: move to Thu 7 Jan with work left on Mon-Wed
setToday(2027, 1, 7)
const od = overdueTasks(pa(), getState().planTasks)
ok(od.length > 0, `overdue work found (${od.length})`)
const days = dayFigures(pa(), getState().planTasks, getState().sessions, '2027-01-04', '2027-01-06')
ok(days.some((d) => d.missed) || days.some((d) => d.partial), 'missed or partly done days identified')
const mv = P.previewMoveOverdue(a, 'spread-week')
P.applyMoveOverdue(a, mv.moves, 'test')
ok(overdueTasks(pa(), getState().planTasks).length === 0, 'missed work redistributed over the coming week')
ok(planTotals(pa(), getState().planTasks).doneMin === 90, 'redistribution keeps completed work')

// Pause for three days (Thu, Fri, Sat): paused days are not missed
P.pausePlan(a, { days: 3, reason: 'ill' })
ok(pa().status === 'paused' && isPausedOn(pa(), '2027-01-08'), 'paused')
setToday(2027, 1, 10)
ok(overdueTasks(pa(), getState().planTasks).filter((t) => t.date >= '2027-01-07').length === 0, 'work on paused days is not overdue')
ok(performance(pa(), getState().planTasks).status === 'paused', 'performance frozen while paused')
const before = pa().currentEnd
P.resumePlan(a, 'shift')
const shifted = pa()
ok(shifted.status === 'active' && shifted.currentEnd > before, `resume with shifted schedule moves the end (${before} -> ${shifted.currentEnd})`)
ok(shifted.originalEnd === '2027-01-17', 'original deadline kept')
ok(currentTasks(shifted, getState().planTasks).filter((t) => t.status !== 'done').every((t) => t.date >= '2027-01-10'), 'remaining tasks moved after the pause')
ok(!currentTasks(shifted, getState().planTasks).some((t) => ['2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17'].includes(t.date) && t.status !== 'done'), 'shifted tasks avoid rest days')

// Pause again and resume keeping the deadline, then from a date, then with a duration
P.pausePlan(b, { days: 1 })
setToday(2027, 1, 11)
P.resumePlan(b, 'keep')
ok(pb().status === 'active' && pb().currentEnd === '2027-01-17', 'resume keeping the deadline')
ok(currentTasks(pb(), getState().planTasks).every((t) => t.date >= '2027-01-11' || t.status === 'done'), 'remaining work re-planned from today')
P.pausePlan(b, {})
P.resumePlan(b, 'from-date', { date: '2027-01-13' })
ok(currentTasks(pb(), getState().planTasks).filter((t) => t.status !== 'done').every((t) => t.date >= '2027-01-13'), 'resume from a chosen date')
P.pausePlan(b, {})
P.resumePlan(b, 'duration', { days: 15 })
ok(pb().currentEnd === '2027-01-25', `resume with a 15-day duration ends Jan 25 (${pb().currentEnd})`)
ok(planTotals(pb(), getState().planTasks).totalMin === 240, 'no work duplicated by resuming')

// Holiday that extends the deadline
const endBefore = pa().currentEnd
P.addBreak(a, { start: '2027-01-12', end: '2027-01-13', label: 'Festival', mode: 'extend' })
const onHoliday = currentTasks(pa(), getState().planTasks).filter((t) => ['2027-01-12', '2027-01-13'].includes(t.date) && t.status !== 'done')
ok(pa().currentEnd > endBefore && onHoliday.length === 0, 'holiday: no work on it, deadline extended')
ok(dayFigures(pa(), getState().planTasks, [], '2027-01-12', '2027-01-12')[0].missed === false, 'holiday is not a missed day')

// Continue with remaining workload, then restart (history kept)
const doneBefore = planTotals(pa(), getState().planTasks).doneMin
P.continuePlan(a, { start: '2027-01-11', end: '2027-01-29' })
ok(pa().versions.length === 2 && planTotals(pa(), getState().planTasks).doneMin === doneBefore, 'continue keeps completed work in the new version')
ok(planTotals(pa(), getState().planTasks).totalMin === 360, 'continue schedules only what is left (total stays 6 h)')
const firstTaskIds = new Set(getState().planTasks.filter((t) => t.planId === a && t.versionId === pa().versions[0].id).map((t) => t.id))
P.restartPlan(a, { start: '2027-01-11', durationDays: 14 })
ok(pa().versions.length === 3 && planTotals(pa(), getState().planTasks).doneMin === 0, 'restart: new version starts at zero')
ok(getState().planTasks.filter((t) => firstTaskIds.has(t.id)).length === firstTaskIds.size, 'restart keeps earlier versions as history')
ok(planTotals(pa(), getState().planTasks).totalMin === 360, 'restart schedules the whole selection again')
ok(planTotals(pb(), getState().planTasks).totalMin === 240, 'plan B still independent')

// Duplicate
const c = P.duplicatePlan(b, { name: 'C', start: '2027-01-11', scope: true, availability: true, prefs: true, duration: true, durationDays: 14 })!
ok(planTotals(getState().plans.find((p) => p.id === c)!, getState().planTasks).doneMin === 0, 'duplicate does not copy progress')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
