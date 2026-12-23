import { setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import { importSyllabus, saveResource, setResourceStatus, setTopicStatus, setVideoDone } from '../../src/store/actions'
import * as P from '../../src/store/planActions'
import { totals, workItems } from '../../src/lib/workload'
import type { Unit } from '../../src/types/models'

/** Every section stays in step with the planner, both ways, and no work is counted twice. */
let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2027, 1, 4)

const unit: Unit[] = [{ id: 'os-u1', label: 'Unit 1', title: 'U', origin: 'manual', topics: [0, 1, 2].map((i) => ({ id: `os-t${i}`, title: `os topic ${i}`, subtopics: [], origin: 'manual' as const })) }]
importSyllabus('os', unit, { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
setSlice('topicMeta', (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, estimates: [{ min: 60, at: '', why: 'test' }] }])))
saveResource({ title: 'OS lectures', type: 'playlist', subjectId: 'os', videos: [{ id: 'v1', title: 'Lect 1', sec: 3600, done: false, topicIds: ['os-t1'], unitId: 'os-u1' }] } as never)
const pl = getState().resources.find((r) => r.title === 'OS lectures')!
saveResource({ title: 'Notes', type: 'reading', subjectId: 'os', topicId: 'os-t2', durationMin: 30 } as never)
const notes = getState().resources.find((r) => r.title === 'Notes')!

const av = { weekdayMin: [600, 600, 600, 600, 600, 600, 600], sessionMin: 120, bufferDays: 0 }
const prefs = { ...P.DEFAULT_SCHEDULE_PREFS, revision: { ...P.DEFAULT_SCHEDULE_PREFS.revision, enabled: false } }
const pid = P.createPlan({ name: 'Links', scope: { subjects: { os: 'all' }, kinds: ['reading', 'lecture', 'practice', 'revision', 'custom'] }, start: '2027-01-04', durationDays: 7, availability: av, prefs })
const tasks = (key: string) => getState().planTasks.filter((t) => t.planId === pid && t.itemKey === key)
const done = () => totals(workItems(getState())).doneMin
ok(tasks('topic:os-t0').length > 0 && tasks(`vid:${pl.id}:v1`).length === 1 && tasks(`res:${notes.id}`).length === 1, 'the plan has sessions for a topic, a lecture and a resource')

// A topic completed on its page or in the syllabus tree.
setTopicStatus('os-t0', 'completed')
ok(tasks('topic:os-t0').every((t) => t.status === 'done' && t.doneElsewhere), 'completing a topic ticks off its planned sessions')
ok(done() === 60, `the hour is counted once (${done()} min)`)
setTopicStatus('os-t0', 'in-progress')
ok(tasks('topic:os-t0').every((t) => t.status === 'pending' && t.doneMin === 0), 'setting it back reopens them')
ok(done() === 0, 'and nothing is left counted')

// The other way: the planner ticks the topic.
for (const t of tasks('topic:os-t0')) P.completeTask(t.id)
ok(getState().progress['os-t0']?.status === 'completed' && done() === 60, 'finishing its sessions in the planner completes the topic, counted once')
P.recordTaskProgress(tasks('topic:os-t0')[0].id, 0)
ok(getState().progress['os-t0']?.status !== 'completed', 'unticking a session sets the topic back')

// A lecture watched in Lectures.
setVideoDone(pl.id, 'v1', true)
ok(tasks(`vid:${pl.id}:v1`).every((t) => t.status === 'done' && t.doneElsewhere), 'watching a lecture ticks off its planned session')
setVideoDone(pl.id, 'v1', false)
ok(tasks(`vid:${pl.id}:v1`).every((t) => t.status === 'pending'), 'unwatching reopens it')
P.completeTask(tasks(`vid:${pl.id}:v1`)[0].id)
ok(getState().resources.find((r) => r.id === pl.id)!.videos![0].done, 'ticking the session in the planner marks the lecture watched')
P.recordTaskProgress(tasks(`vid:${pl.id}:v1`)[0].id, 0)
ok(!getState().resources.find((r) => r.id === pl.id)!.videos![0].done, 'and unticking it marks it unwatched')

// A resource finished in the library.
setResourceStatus(notes.id, 'completed')
ok(tasks(`res:${notes.id}`).every((t) => t.status === 'done' && t.doneElsewhere), 'finishing a resource ticks off its session')
setResourceStatus(notes.id, 'in-progress')
ok(tasks(`res:${notes.id}`).every((t) => t.status === 'pending'), 'setting it back reopens it')

// Plans that are not running, and older versions, are left alone.
P.archivePlan(pid)
setTopicStatus('os-t2', 'completed')
ok(tasks('topic:os-t2').every((t) => t.status === 'pending'), 'an archived plan is not changed')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
if (fails) process.exitCode = 1
