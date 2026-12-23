// Marks and assignments per subject: what can be saved, what adds up, and what shows as coming up.
import { setToday } from './fakeDate'
import { getState } from '../../src/store/store'
import { deleteSubject, removeAssessment, saveAssessment } from '../../src/store/actions'
import { assessmentsFor, comingUp, marksTotal } from '../../src/lib/assessments'
import { merge3 } from '../../src/lib/merge'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2026, 12, 22)
const all = () => getState().prefs.assessments ?? {}
const base = { subjectId: 'os', kind: 'assignment' as const, title: 'Scheduling assignment', date: '2026-12-28' }

ok(saveAssessment({ ...base, title: '   ' }).error === 'Give it a title.', 'a title is needed')
ok(saveAssessment({ ...base, date: '2026-02-30' }).error === 'Choose a date.', 'a day that does not exist is refused')
ok(saveAssessment({ ...base, marks: 5 }).error === 'Say what the marks are out of.', 'marks need a maximum')
ok(saveAssessment({ ...base, marks: 11, outOf: 10 }).error === 'Marks must be between 0 and 10.', 'marks cannot pass the maximum')
ok(saveAssessment({ ...base, outOf: 0 }).error === '"Out of" must be between 1 and 1000.', 'the maximum is a sensible number')
ok(Object.keys(all()).length === 0, 'nothing refused was saved')

const a = saveAssessment({ ...base, title: '  Scheduling assignment  ', outOf: 10 }).id!
ok(all()[a]?.title === 'Scheduling assignment', 'the title is trimmed')
saveAssessment({ ...base, kind: 'quiz', title: 'Quiz 1', date: '2026-12-10', marks: 7, outOf: 10, done: true })
saveAssessment({ ...base, kind: 'midsem', title: 'Mid-sem', date: '2027-01-05', marks: 30, outOf: 40, done: true })
const late = saveAssessment({ ...base, title: 'Lab file', date: '2026-12-20' }).id!
saveAssessment({ ...base, subjectId: 'cn', title: 'CN test', kind: 'quiz', date: '2026-12-22' })

ok(assessmentsFor(all(), 'os').map((x) => x.title).join() === 'Quiz 1,Lab file,Scheduling assignment,Mid-sem', 'a subject lists its own, by date')
const t = marksTotal(assessmentsFor(all(), 'os'))
ok(t.got === 37 && t.outOf === 50, `only marked work counts towards the total (${t.got}/${t.outOf})`)
ok(comingUp(all(), '2026-12-22').map((x) => x.title).join() === 'Lab file,CN test,Scheduling assignment', 'coming up: unfinished work, overdue first, then by date')

saveAssessment({ ...all()[late], done: true })
ok(!comingUp(all(), '2026-12-22').some((x) => x.title === 'Lab file'), 'finished work is no longer coming up')
ok(Object.keys(all()).length === 5, 'saving an existing one changes it, without adding another')

// Two devices each adding one keep both (the settings record merges entry by entry).
const was = getState().prefs
const mine = { ...was, assessments: { ...was.assessments, m: { ...all()[a], id: 'm' } } }
const theirs = { ...was, assessments: { ...was.assessments, t: { ...all()[a], id: 't' } } }
const merged = merge3(was, mine, theirs)!
ok(!!merged.assessments?.m && !!merged.assessments?.t, 'two devices adding work keep both')

removeAssessment(a)
ok(!all()[a], 'it can be removed')
deleteSubject('os')
ok(Object.values(all()).every((x) => x.subjectId !== 'os') && Object.values(all()).some((x) => x.subjectId === 'cn'), 'deleting a subject removes its marks, and no others')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
