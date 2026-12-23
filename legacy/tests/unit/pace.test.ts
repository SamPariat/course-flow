// Your own pace per course, learned from timed sections, and applied to the estimates only when you say so.
import { defaultSectionPrefs, normalizeSectionPrefs, sectionPace, sectionTime, type CourseDef, type SectionDef } from '../../src/courseplanner/sections'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const sec = (id: string): SectionDef => ({ id, title: id, label: '', lectures: '', lectureCount: 0, lecHours: 0, pages: 20 })
const course: CourseDef = { id: 'c', name: 'C', color: '', examDate: '', weight: 1, sections: ['a', 'b', 'd', 'e'].map(sec) }
// 20 pages at 3 min, 30% extra = 78 minutes a section
const prefs = { ...defaultSectionPrefs(), done: { 'c:a': true, 'c:b': true, 'c:d': true } }
const timed = (id: string, minutes: number) => ({ taskId: `section:c:${id}`, minutes })

ok(sectionPace(course, prefs, []).samples === 0, 'nothing timed: no pace')
const two = sectionPace(course, prefs, [timed('a', 117), timed('b', 117)])
ok(two.samples === 2 && two.ratio === null, 'two finished sections are not enough to judge')
const three = sectionPace(course, prefs, [timed('a', 117), timed('b', 60), timed('b', 57), timed('d', 117)])
ok(three.samples === 3 && three.ratio === 1.5, `three timed sections give the pace, several sittings added up (${three.ratio})`)
ok(sectionPace(course, prefs, [timed('a', 117), timed('b', 117), timed('d', 117), timed('e', 5)]).ratio === 1.5, 'a section you have not finished is not counted')
ok(sectionPace(course, prefs, [timed('a', 117), timed('b', 117), { taskId: 'section:other:d', minutes: 117 }, { minutes: 500 }]).samples === 2, 'other courses and untimed study are not counted')
ok(sectionPace(course, prefs, ['a', 'b', 'd'].map((i) => timed(i, 2000))).ratio === 3, 'a wild figure is limited')

const paced = { ...prefs, pace: { c: 1.5 } }
ok(sectionTime(course.sections[3], 'c:e', paced).hours === 1.95 && sectionTime(course.sections[3], 'c:e', prefs).hours === 1.3, 'the pace applies to that course’s estimates')
ok(sectionTime(course.sections[3], 'other:e', paced).hours === 1.3, 'and no other course')
ok(sectionTime(course.sections[3], 'c:e', { ...paced, hours: { 'c:e': 2 } }).hours === 2, 'hours you typed are left as typed')
ok(sectionPace(course, paced, ['a', 'b', 'd'].map((i) => timed(i, 117))).ratio === 1.5, 'the pace is always measured against the standard estimate')
ok(normalizeSectionPrefs(paced).pace.c === 1.5 && Object.keys(normalizeSectionPrefs({}).pace).length === 0, 'a saved pace is kept; an older plan has none')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
