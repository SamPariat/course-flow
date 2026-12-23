// Every page has its own browser title, so open tabs and history entries can be told apart.
import { pageTitle } from '../../src/lib/pageTitle'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const names = { subject: (id: string) => ({ os: 'Operating Systems' } as Record<string, string>)[id], topic: (id: string) => ({ 'os t/1': 'Processes' } as Record<string, string>)[id] }
const t = (p: string) => pageTitle(p, names)

ok(t('/') === 'Dashboard · CourseFlow', 'the start page')
ok(t('/subjects/os') === 'Operating Systems · CourseFlow', 'a subject is named')
ok(t('/subjects/os/import') === 'Import syllabus, Operating Systems · CourseFlow', 'importing a syllabus')
ok(t('/topics') === 'All topics · CourseFlow', 'the topic list')
ok(t('/topics/os%20t%2F1') === 'Processes · CourseFlow', 'a topic is named, even with an escaped address')
ok(t('/topics/os%20t%2F1/edit') === 'Edit Processes · CourseFlow', 'editing a topic')
ok(t('/topics/gone') === 'Topic · CourseFlow', 'a missing topic still gets a title')
ok(t('/questions') === 'Question Bank · CourseFlow' && t('/questions/bk-1') === 'Question · CourseFlow', 'the bank and one question')
ok(t('/planner/new') === 'Study Planner · CourseFlow', 'the older planner')
ok(t('/nope') === 'Page not found · CourseFlow', 'unknown addresses')

if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
