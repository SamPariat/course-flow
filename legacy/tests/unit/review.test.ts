import { advance, setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import { importSyllabus } from '../../src/store/actions'
import * as P from '../../src/store/planActions'
import * as T from '../../src/store/timer'
import * as R from '../../src/store/reviewActions'
import { calibration } from '../../src/lib/calibration'
import { currentTasks, overdueTasks, planTotals } from '../../src/lib/planStats'
import { originalTopicEstimate, topicEstimate } from '../../src/lib/workload'
import { buildIndex } from '../../src/lib/derive'
import type { PlanTask, Unit } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const day = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); setToday(y, m, d) }

const unit = (sid: string, n: number): Unit[] => [{ id: `${sid}-u1`, label: 'Unit 1', title: 'U', origin: 'manual', topics: Array.from({ length: n }, (_, i) => ({ id: `${sid}-t${i}`, title: `${sid} topic ${i}`, subtopics: [], origin: 'manual' as const })) }]
importSyllabus('os', unit('os', 6), { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
importSyllabus('cn', unit('cn', 4), { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
setSlice('topicMeta', (m) => {
  const n = { ...m }
  for (const k of Object.keys(n)) n[k] = { ...n[k], estimates: [{ min: k === 'os-t0' ? 120 : 60, at: new Date().toISOString(), why: 'test' }] }
  return n
})
const kinds = ['reading', 'lecture', 'practice', 'revision', 'custom'] as const
const prefs = { ...P.DEFAULT_SCHEDULE_PREFS }

/* ---------------------------------------------------------------- timer */
advance(1)
const a = P.createPlan({ name: 'A', scope: { subjects: { os: 'all' }, kinds: [...kinds] }, start: '2027-01-04', durationDays: 14, availability: { weekdayMin: [0, 120, 120, 120, 120, 120, 0], sessionMin: 60, bufferDays: 0 }, prefs })
const pa = () => getState().plans.find((p) => p.id === a)!
const tasks = () => currentTasks(pa(), getState().planTasks).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
const t0 = tasks().filter((t) => t.topicId === 'os-t0')
ok(t0.length === 2 && t0.every((t) => t.estimateMin === 60 && t.date <= '2027-01-10'), `topic 0 planned as two 60-min sessions in week 1 (${t0.map((t) => t.date)})`)
const week1 = tasks().filter((t) => t.date <= '2027-01-10')
ok(week1.length >= 4, `at least four sessions in week 1 (${week1.length})`)

day(t0[0].date)
ok(T.startTimer({ planId: a, taskId: t0[0].id, subjectId: 'os', topicId: 'os-t0', label: t0[0].title }), 'timer starts')
ok(!T.startTimer({ label: 'second' }), 'a second timer cannot start while one runs')
advance(60); T.pauseTimer(); advance(30); T.resumeTimer(); advance(90)
ok(Math.round(T.elapsedMs(getState().timer!) / 60000) === 150, 'elapsed time from timestamps, excluding the pause (150 min)')
ok(getState().timer?.runningSince !== null && getState().timer?.accumulatedMs === 60 * 60000, 'timer state is stored, so a refresh keeps it')
const s1 = T.finishTimer({})!
P.recordTaskProgress(t0[0].id, t0[0].estimateMin)
ok(s1.minutes === 150 && s1.taskId === t0[0].id, 'finishing records one 150-min session for the task')
ok(T.finishTimer({}) === undefined && getState().sessions.length === 1, 'finishing twice records nothing more')
ok(planTotals(pa(), getState().planTasks).doneMin === 60, 'workload done counts the 60-min estimate, not the 150 min spent')

// The second session of topic 0, then one more task in week 1, with time entered by hand.
day(t0[1].date)
T.logSession({ planId: a, taskId: t0[1].id, subjectId: 'os', topicId: 'os-t0', label: 'manual', date: t0[1].date, minutes: 150 })
P.completeTask(t0[1].id)
const third = week1.find((t) => t.topicId !== 'os-t0')!
day(third.date)
T.logSession({ planId: a, taskId: third.id, subjectId: 'os', topicId: third.topicId, label: 'manual', date: third.date, minutes: 60 })
P.completeTask(third.id)
ok(getState().progress['os-t0']?.status === 'completed' && getState().itemProgress['topic:os-t0'].doneMin === 120, 'topic 0 complete after both sessions')

// Monday of week 2: one week-2 task done early (60 min), the rest of week 1 left unfinished.
day('2027-01-11')
const early = tasks().find((t) => t.date > '2027-01-11' && t.status === 'pending')!
T.logSession({ planId: a, taskId: early.id, subjectId: 'os', topicId: early.topicId, label: 'manual', date: '2027-01-11', minutes: 60 })
P.completeTask(early.id)

/* ---------------------------------------------------------- calibration */
const cal = calibration(getState())
const rd = cal.kinds.find((k) => k.kind === 'reading')!
ok(rd.samples === 4 && Math.abs(rd.ratio - 1.75) < 1e-9 && rd.suggested === 1.75 && rd.suggest, `reading: 4 samples, 420 of 240 planned, suggests pace 1.75 (${rd.samples}, ${rd.ratio})`)
const tp = cal.topics.find((t) => t.topicId === 'os-t0')!
ok(tp.suggest && tp.suggested === 170, `topic 0 slower than reading in general: 120 -> 170 suggested (${tp.suggested})`)
ok(!cal.topics.some((t) => t.topicId !== 'os-t0' && t.suggest), 'single-sample topics: no suggestion')

/* -------------------------------------------------------- weekly review */
ok(R.defaultReviewWeek(pa(), '2027-01-11') === '2027-01-04', 'default review week on Monday: the last full week')
ok(R.defaultReviewWeek(pa(), '2027-01-17') === '2027-01-11', 'on Sunday: the current week')
ok(JSON.stringify(R.planWeeks(pa(), '2027-01-11')) === '["2027-01-11","2027-01-04"]', 'plan weeks so far, newest first')

const before = JSON.stringify(getState())
const d1 = R.draftReview(pa(), '2027-01-04')
ok(JSON.stringify(getState()) === before, 'a review draft changes nothing')
const week1Planned = week1.reduce((n, t) => n + t.estimateMin, 0)
ok(d1.stats.plannedMin === week1Planned && d1.stats.doneMin === 180 && d1.stats.actualMin === 360, `week 1: ${week1Planned} planned, 180 done, 360 study (${d1.stats.plannedMin}/${d1.stats.doneMin}/${d1.stats.actualMin})`)
ok(d1.stats.incompleteTasks === week1.length - 3, `unfinished tasks of week 1 counted (${d1.stats.incompleteTasks})`)
const kindsOf = (l: { kind: string }[]) => l.map((x) => x.kind).sort().join(',')
ok(kindsOf(d1.suggestions).includes('move-incomplete') && kindsOf(d1.suggestions).includes('kind-pace') && kindsOf(d1.suggestions).includes('topic-estimate'), `suggestions: ${kindsOf(d1.suggestions)}`)
ok(d1.findings[0].startsWith('Done 3 h of the'), `first finding: ${d1.findings[0]}`)

// Apply "move unfinished" the way the page does: save the review as it was, then apply.
const mv = d1.suggestions.find((x) => x.kind === 'move-incomplete')!
R.saveReview(pa(), '2027-01-04', { ...d1, suggestions: d1.suggestions.map((x) => (x.id === mv.id ? { ...x, status: 'applied' as const } : x)) })
R.applySuggestion(pa(), mv, '2027-01-04')
ok(overdueTasks(pa(), getState().planTasks).length === 0, 'no overdue work after moving it into the coming week')
const moved = getState().planTasks.filter((t) => (mv.data.taskIds as string[]).includes(t.id))
ok(moved.every((t) => t.date >= '2027-01-11' && t.date <= pa().currentEnd && t.pinned && t.moves?.at(-1)?.why.startsWith('Weekly review')), `moved within the plan, pinned, with the reason (${moved.map((t) => t.date)})`)
ok(getState().reviews.length === 1 && getState().reviews[0].suggestions.find((x) => x.id === mv.id)?.status === 'applied', 'review saved with the applied suggestion')
ok(getState().reviews[0].stats.incompleteTasks === week1.length - 3, 'saved figures are those from before the change')
ok(!R.stillApplicable(pa(), { ...mv, status: 'open' }), 'the move no longer applies once done')

// Update the review: no duplicates, decisions kept.
R.saveReview(pa(), '2027-01-04', R.draftReview(pa(), '2027-01-04'))
const rev = () => getState().reviews[0]
ok(getState().reviews.length === 1 && rev().suggestions.filter((x) => x.kind === 'move-incomplete').length === 1 && rev().suggestions.filter((x) => x.kind === 'topic-estimate').length === 1 && rev().suggestions.filter((x) => x.kind === 'kind-pace').length === 1, `updating keeps one of each (${kindsOf(rev().suggestions)})`)

// Approve the topic estimate, then the reading pace.
const te = rev().suggestions.find((x) => x.kind === 'topic-estimate')!
R.applySuggestion(pa(), te, '2027-01-04'); R.setSuggestionStatus(rev().id, te.id, 'applied')
const topic0 = buildIndex(getState().syllabi).byTopic.get('os-t0')!.topic
ok(topicEstimate(getState().topicMeta['os-t0'], topic0) === 170 && originalTopicEstimate(getState().topicMeta['os-t0'], topic0) === 120, 'topic estimate 170 now, original 120 kept')
ok(getState().topicMeta['os-t0'].estimates.at(-1)!.why.startsWith('Calibrated from your actual time'), 'the change says where it came from')
const kp = rev().suggestions.find((x) => x.kind === 'kind-pace')!
R.applySuggestion(pa(), kp, '2027-01-04'); R.setSuggestionStatus(rev().id, kp.id, 'applied')
ok(getState().calibration.reading?.factor === 1.75 && getState().calibration.reading?.history.length === 1, 'reading pace 1.75, with history')
ok(!calibration(getState()).kinds.some((k) => k.suggest) && !calibration(getState()).topics.some((k) => k.suggest), 'no repeat suggestions from samples planned before the change')
const untouched = tasks().filter((t) => t.status === 'pending' && !t.pinned)
ok(untouched.every((t) => t.estimateMin === 60), 'approving changes no planned task by itself')

// Re-plan: new sessions at the approved pace; finishing one counts its topic's own estimate.
advance(1)
P.replan(a)
const fresh = tasks().filter((t) => t.status === 'pending' && !t.pinned)
ok(fresh.length > 0 && fresh.every((t) => t.scale === 1.75), `re-planned sessions carry the pace (${fresh.map((t) => `${t.estimateMin}@${t.scale}`)})`)
const ft = fresh[0]
const ftTopicTasks = fresh.filter((t) => t.itemKey === ft.itemKey)
ok(ftTopicTasks.reduce((n, t) => n + t.estimateMin, 0) === 105, `a 60-min topic is planned at 105 min (${ftTopicTasks.map((t) => t.estimateMin)})`)
for (const t of ftTopicTasks) P.completeTask(t.id)
ok(getState().itemProgress[ft.itemKey!].doneMin === 60 && getState().progress[ft.topicId!]?.status === 'completed', `progress counts 60 min of the topic, not 105 (${getState().itemProgress[ft.itemKey!].doneMin})`)
P.uncompleteTask(ftTopicTasks[0].id)
ok(getState().progress[ft.topicId!]?.status !== 'completed', 'undoing a session reopens the topic')
P.completeTask(ftTopicTasks[0].id)

// Dismissing a pace suggestion hides it until there are more samples.
const extra = [0, 1, 2, 3].map((i) => P.addTask({ planId: a, date: '2027-01-12', title: `Extra reading ${i}`, kind: 'reading', subjectId: 'os', estimateMin: 60 }))
day('2027-01-12')
for (const id of extra.slice(0, 3)) { T.logSession({ planId: a, taskId: id, subjectId: 'os', label: 'x', date: '2027-01-12', minutes: 120 }); P.completeTask(id) }
const k2 = calibration(getState()).kinds.find((k) => k.kind === 'reading')!
ok(k2.suggest && k2.samples === 3 && k2.suggested === 3.5, `new samples at 2x planned suggest 3.5 (${k2.samples}, ${k2.suggested})`)
R.dismissKindPace('reading', k2.samples)
ok(!calibration(getState()).kinds.find((k) => k.kind === 'reading')!.suggest, 'dismissed: not suggested again')
T.logSession({ planId: a, taskId: extra[3], subjectId: 'os', label: 'x', date: '2027-01-12', minutes: 120 }); P.completeTask(extra[3])
ok(calibration(getState()).kinds.find((k) => k.kind === 'reading')!.suggest, 'suggested again once there is a new sample')

/* ------------------------------------------- weekday and add-time suggestions */
setSlice('calibration', () => ({}))
day('2027-01-04')
const b = P.createPlan({ name: 'B', scope: { subjects: { cn: 'all' }, kinds: [...kinds] }, start: '2027-01-04', durationDays: 21, availability: { weekdayMin: [0, 60, 0, 60, 0, 0, 0], sessionMin: 60, bufferDays: 0 }, prefs })
const c = P.createPlan({ name: 'C', scope: { subjects: { cn: 'all' }, kinds: [...kinds] }, start: '2027-01-04', durationDays: 14, availability: { weekdayMin: [0, 30, 30, 30, 30, 30, 0], sessionMin: 60, bufferDays: 0 }, prefs })
const pb = () => getState().plans.find((p) => p.id === b)!
const pc = () => getState().plans.find((p) => p.id === c)!
const tb = currentTasks(pb(), getState().planTasks)
ok(tb.length === 4 && JSON.stringify(tb.map((t) => t.date).sort()) === '["2027-01-04","2027-01-11","2027-01-13","2027-01-20"]', `plan B sessions (${tb.map((t) => t.date)})`)

// Plan C: nothing done in week 1; the rest no longer fits 30 min a day.
day('2027-01-11')
const d3 = R.draftReview(pc(), '2027-01-04')
const add = d3.suggestions.find((x) => x.kind === 'add-time')
ok(!!add && add.data.min === 30, `behind and short of time: add 30 min a day (${add?.text})`)
R.applySuggestion(pc(), add!, '2027-01-04')
ok(pc().availability.weekdayMin.join() === '0,60,60,60,60,60,0', 'study days now 1 h')
const ct = currentTasks(pc(), getState().planTasks).filter((t) => t.status === 'pending')
ok(ct.every((t) => t.date >= '2027-01-11' && t.date <= '2027-01-17') && ct.reduce((n, t) => n + t.estimateMin, 0) === 240, `all remaining work fits before the deadline (${ct.map((t) => t.date)})`)

// Plan B: nothing done on two Mondays.
day('2027-01-19')
const d2 = R.draftReview(pb(), '2027-01-11')
const light = d2.suggestions.filter((x) => x.kind === 'lighten-day')
ok(light.length === 1 && light[0].data.weekday === 1 && light[0].data.min === 30, `nothing done on two Mondays: lighten Mondays to 30 min (${light.map((x) => x.text)})`)
ok(!d2.suggestions.some((x) => x.kind === 'add-time'), 'no add-time with one study day left')
const mv2 = d2.suggestions.find((x) => x.kind === 'move-incomplete')
ok(!!mv2 && d2.stats.incompleteTasks === 2, 'the two unfinished tasks of week 2 are offered to move')
R.applySuggestion(pb(), light[0], '2027-01-11')
ok(pb().availability.weekdayMin[1] === 30, 'Mondays now 30 min')
const after = currentTasks(pb(), getState().planTasks).filter((t) => t.status === 'pending')
const byDate = new Map<string, number>()
for (const t of after) byDate.set(t.date, (byDate.get(t.date) ?? 0) + t.estimateMin)
ok([...byDate].every(([d, m]) => new Date(`${d}T12:00`).getDay() !== 1 || m <= 30) && after.every((t: PlanTask) => t.date >= '2027-01-19'), `re-planned from today within the new limits (${[...byDate]})`)
ok(planTotals(pb(), getState().planTasks).totalMin === 240, 'the workload itself is unchanged')
ok(!R.stillApplicable(pb(), mv2!), 'the move suggestion lapses once re-planning has handled those tasks')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED', key(new Date()))
if (fails) process.exit(1)
