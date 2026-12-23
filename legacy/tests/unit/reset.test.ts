// The three resets clear exactly what the PRD's table says, undo puts it back without losing newer work, and the
// site's own content always survives.
import { setToday } from './fakeDate'
import { applySetup, applyVideoWatched, classroomPlaylists, createDefaultState, loadSavedState, reconcileStudyLog, resetPlan } from '../../src/courseplanner/CourseFlow'
import { applyReset, countData, ITEMS, RESETS, type ResetItem } from '../../src/lib/reset'
import { undoInto } from '../../src/store/cleared'
import { emptyData, getState, replaceAll, setSlice } from '../../src/store/store'
import { BOOK_QUESTIONS, builtinQuestions, builtinSyllabi, importReceivedSyllabi, missingBuiltin, restoreBuiltin, addLecturesOnce } from '../../src/store/seed'
import { primeBookCatalog, type BookCatalog } from '../../src/lib/bookQuestions'
import catalog from '../../src/data/bookQuestions.json'
import type { AppData } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2026, 12, 23)
;(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
const now = '2026-12-22T10:00:00.000Z'
const cat = catalog as unknown as BookCatalog
primeBookCatalog(cat)

/* ---- before the planner is set up */
const cards = (classroomPlaylists([]) as any[]).map((r) => r.id)
ok(cards.length === 5 && cards.every((id) => id.startsWith('plan:')), `the five courses show in the Classroom before the planner is set up (${cards.length})`)

/* ---- a full account */
function full(): AppData {
  replaceAll(emptyData())
  importReceivedSyllabi()
  addLecturesOnce()
  setSlice('questions', () => [...builtinQuestions(cat, 'all'), { ...builtinQuestions(cat, 'all')[0], id: 'q-own', subjectId: 'cn', statement: 'mine' }])
  let plan: any = applySetup({ ...createDefaultState(), needsSetup: true }, { courseIds: ['os_full', 'cn_full'], startDate: '2026-12-15', hours: 3, exams: { os_full: '2027-01-10' } })
  plan = applyVideoWatched({ ...plan, watched: {} }, 'plan:os_full', { id: 'L1' } as any, true, '2026-12-20')
  plan = applyVideoWatched(plan, 'plan:cn_full', { id: 'L1' } as any, true, '2026-12-21')
  plan = { ...plan, assignmentChecks: { os_1: true }, engDayNotes: { '2026-12-20': 'day note' }, engDayOverrides: { '2026-12-25': { rest: true } }, goalDates: { eng: '2027-02-01' }, bookmarks: [{ id: 'x' }], engHistory: [{ iso: '2026-12-16' }] }
  setSlice('coursePlan', () => plan)
  reconcileStudyLog(plan)
  const os = getState().syllabi.os.units[0].topics[0].id
  const cn = getState().syllabi.cn.units[0].topics[0].id
  setSlice('progress', () => ({ [os]: { status: 'completed', completedAt: now }, [cn]: { status: 'completed', completedAt: now } }))
  setSlice('notes', () => ({ [os]: { text: 'topic note', updatedAt: now } }) as any)
  setSlice('attempts', () => [{ id: 'a1', questionId: getState().questions.find((q) => q.subjectId === 'os')!.id, at: now, result: 'correct' }, { id: 'a2', questionId: 'q-own', at: now, result: 'wrong' }] as any)
  setSlice('sessions', (l) => [...l, { id: 's1', date: '2026-12-20', minutes: 50, source: 'timer', subjectId: 'os', createdAt: now }] as any)
  setSlice('activity', () => [{ at: now, type: 'topic-completed' }] as any)
  setSlice('classroom', () => ({ 'plan:os_full:L1': { resourceId: 'plan:os_full', videoId: 'L1', posSec: 90, notes: [{ id: 'n', sec: 5, text: 'x', createdAt: now }], bookmarks: [], checkpoints: [], updatedAt: now } }))
  setSlice('bookmarks', () => [{ kind: 'topic', id: os, at: now }])
  setSlice('resources', (l) => [...l.map((r) => ({ ...r, videos: r.videos?.map((v, i) => (i ? v : { ...v, done: true, doneAt: now })) })), { id: 'r-own', title: 'My playlist', type: 'playlist', subjectId: 'os', status: 'not-started', videos: [], createdAt: now, updatedAt: now }] as any)
  setSlice('prefs', (p) => ({ ...p, displayName: 'Jay', fontSize: 'lg', reminder: { on: true, time: '18:00' }, assessments: { t: { id: 't', subjectId: 'os', kind: 'endsem', date: '2027-01-10' } }, mocks: { m: { id: 'm' } }, classroomSpeed: { 'plan:os_full': 2 }, timerChoice: { minutes: 45, breakMin: 5 }, added: [...(p.added ?? []), BOOK_QUESTIONS] }) as any)
  return structuredClone(getState())
}
const before = full()
const lists = classroomPlaylists(before.resources.filter((r) => r.videos?.length)) as any
const reset = (id: keyof typeof RESETS, items: ResetItem[] = RESETS[id].items, subject?: string) =>
  applyReset(structuredClone(before), { items, subject, today: '2026-12-23', resetPlan: resetPlan as any, fresh: () => ({ questions: builtinQuestions(cat, 'all'), ...builtinSyllabi() }) })

/** Is each row of the table there? true = something is left. */
const has: Record<string, (d: AppData) => boolean> = {
  'built-in content': (d) => Object.keys(d.syllabi).length === 5 && d.questions.filter((q) => q.id.startsWith('bk-')).length === builtinQuestions(cat, 'all').length && d.resources.some((r) => r.id === 'res-adc-gate-academy-comm') && d.subjects.length === 5,
  'name, reading size, reminders': (d) => d.prefs.displayName === 'Jay' && d.prefs.fontSize === 'lg' && !!d.prefs.reminder?.on,
  'lecture ticks': (d) => Object.values((d.coursePlan as any)?.watched ?? {}).some((m: any) => Object.keys(m).length) || d.resources.some((r) => r.videos?.some((v) => v.done)),
  'homework ticks': (d) => Object.keys((d.coursePlan as any)?.assignmentChecks ?? {}).length > 0,
  'topic ticks': (d) => Object.values(d.progress).some((p) => p.status === 'completed'),
  'place in lectures': (d) => Object.values(d.classroom).some((l) => l.posSec > 0),
  answers: (d) => d.attempts.length > 0,
  'study hours': (d) => d.sessions.reduce((n, s) => n + s.minutes, 0) === before.sessions.reduce((n, s) => n + s.minutes, 0),
  streak: (d) => d.activity.length > 0,
  'mock results': (d) => !!d.prefs.mocks && Object.keys(d.prefs.mocks).length > 0,
  'exam dates and marks': (d) => !!d.prefs.assessments && Object.keys(d.prefs.assessments).length > 0 && ((d.coursePlan as any)?.engLibrary ?? []).some((c: any) => c.examDate),
  'day changes': (d) => Object.keys((d.coursePlan as any)?.engDayOverrides ?? {}).length > 0,
  notes: (d) => Object.keys(d.notes).length > 0 && Object.values(d.classroom).some((l) => l.notes.length) && d.bookmarks.length > 0 && !!(d.coursePlan as any)?.engDayNotes?.['2026-12-20'],
  'what you added': (d) => d.questions.some((q) => q.id === 'q-own') && d.resources.some((r) => r.id === 'r-own'),
  'chosen courses, hours, speeds': (d) => ((d.coursePlan as any)?.engLibrary ?? []).filter((c: any) => c.active).length === 2 && d.prefs.classroomSpeed?.['plan:os_full'] === 2,
}
ok(Object.values(has).every((f) => f(before)), `the sample account has every row (${Object.entries(has).filter(([, f]) => !f(before)).map(([k]) => k)})`)

const K = true, C = false
const table: Record<string, [boolean, boolean, boolean]> = {
  'built-in content': [K, K, K], 'name, reading size, reminders': [K, K, K],
  'lecture ticks': [C, C, C], 'homework ticks': [C, C, C], 'topic ticks': [C, C, C], 'place in lectures': [C, C, C], answers: [C, C, C],
  'study hours': [K, C, C], streak: [K, C, C], 'mock results': [K, C, C],
  'exam dates and marks': [K, C, C], 'day changes': [K, C, C],
  notes: [K, K, C], 'what you added': [K, K, C], 'chosen courses, hours, speeds': [K, K, C],
}
;(['start-over', 'new-term', 'delete-all'] as const).forEach((id, i) => {
  const after = reset(id)
  for (const [row, want] of Object.entries(table)) ok(has[row](after) === want[i], `${RESETS[id].label}: ${row} ${want[i] ? 'stay' : 'go'}`)
})
const over = reset('start-over')
ok((over.coursePlan as any).settings.engStartDate === '2026-12-23', 'starting over starts the plan today, so nothing is missed at once')
ok(!over.sessions.some((s) => s.id.startsWith('cp:')) && over.sessions.length === before.sessions.length, 'hours logged by ticks are kept as ordinary study time')
replaceAll(structuredClone(over)); reconcileStudyLog(getState().coursePlan)
ok(getState().sessions.length === before.sessions.length, 'and the planner does not take them away afterwards')
ok(reset('delete-all').coursePlan === null || (reset('delete-all').coursePlan as any).needsSetup === true, 'after deleting all data the planner asks for courses again')

/* ---- single items and one subject */
const only = reset('start-over', ['answers'])
ok(!has.answers(only) && has['lecture ticks'](only) && has['topic ticks'](only), 'an unticked item stays')
const os = reset('start-over', RESETS['start-over'].items, 'os')
const w = (os.coursePlan as any).watched
ok(!Object.keys(w.os_full ?? {}).length && Object.keys(w.cn_full).length === 1, "one subject: only that subject's lectures")
ok(Object.keys(os.progress).length === 1 && os.attempts.length === 1 && has['study hours'](os), "one subject: only its topics and answers, and no hours")

/* ---- counts shown before anything happens */
const n = countData(before, lists)
ok(n.lectures === 3 && n.topics === 2 && n.answers === 2 && n.notes === 5 && n.added === 2, `the window counts what is there (${JSON.stringify(n)})`)
ok(ITEMS.every((i) => i.label && i.id in n), 'every item has a name and a count')

/* ---- undo */
const after = reset('new-term')
const later = structuredClone(after)
later.attempts = [{ id: 'a9', questionId: 'q-own', at: '2026-12-24T10:00:00.000Z', result: 'correct' }] as any
later.coursePlan = applyVideoWatched(later.coursePlan, 'plan:cn_full', { id: 'L5' } as any, true, '2026-12-24')
const changed = (Object.keys(before) as (keyof AppData)[]).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
const pick = (d: AppData) => Object.fromEntries(changed.map((k) => [k, d[k]]))
const back = undoInto(later, { before: pick(before), after: pick(after) } as any)
ok(Object.entries(has).every(([, f]) => f(back)), `undo brings every row back (${Object.entries(has).filter(([, f]) => !f(back)).map(([k]) => k)})`)
ok(back.attempts.length === 3 && Object.keys((back.coursePlan as any).watched.cn_full).length === 2, 'and keeps what was done after the reset')

/* ---- the old reset, and Restore */
const wipe = async () => {
  replaceAll({ ...emptyData(), prefs: before.prefs })
  const gone = missingBuiltin(getState())
  ok(gone.syllabi.length === 5 && gone.questions.length === 5 && gone.playlists.length === 1, `after the old reset, Restore sees what is missing (${JSON.stringify(gone)})`)
  const r = await restoreBuiltin()
  const d = getState()
  ok(r.syllabi === 5 && r.questions === 7443 && r.playlists === 1 && !r.error, `one click brings back 5 syllabi, 7,443 questions and the playlist (${JSON.stringify(r)})`)
  ok(d.resources[0].videos!.length === 31 && has['built-in content'](d), 'with all 31 lectures')
  ok(Object.values(missingBuiltin(d)).every((l) => !l.length), 'then nothing is missing')
  ok(d.prefs.displayName === 'Jay' && !d.sessions.length, 'your own data is not touched')
  setSlice('questions', (l) => l.filter((q) => !q.id.startsWith('bk-os-T')))
  ok(!missingBuiltin(getState()).questions.length, 'one book taken out on purpose is not reported as missing')
  replaceAll(emptyData())
  ok(Object.values(missingBuiltin(getState())).every((l) => !l.length), 'a new browser that is still filling up is not told anything is missing')
  ok(loadSavedState().state.needsSetup === true, 'and is still asked to set the planner up')
}
wipe().then(() => {
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  if (fails) process.exit(1)
})
