// Search finds what is in the Course Planner: its lectures, homework and sections, not only what you typed in yourself.
import { setToday } from './fakeDate'
import { createDefaultState, plannerSearchEntries } from '../../src/courseplanner/CourseFlow'
import { searchAll } from '../../src/lib/search'
import { emptyData, setSlice } from '../../src/store/store'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2026, 12, 22)
;(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
;(globalThis as any).window = (globalThis as any).window ?? { location: { hash: '' } }

setSlice('coursePlan', () => null)
ok(plannerSearchEntries().some((e: any) => e.kind === 'lecture'), 'lectures can be found before the planner is set up')
setSlice('coursePlan', () => createDefaultState() as any)
const entries = plannerSearchEntries()
const find = (q: string) => searchAll(emptyData(), q, entries)
for (const q of ['Hidden Terminal', 'COCOMO', 'Banker', 'Pressman']) ok(find(q).length > 0, `"${q}" is found (${find(q).length})`)
ok(find('Waterfall').some((h) => h.kind === 'lecture' && h.to.startsWith('/classroom?r=plan%3Ase_nptel')), 'a lecture with a video opens in the Classroom')
ok(find('Hidden Terminal').some((h) => h.kind === 'lecture' && /^\/classroom\?r=plan%3Acn_full&v=L\d+$/.test(h.to)), 'and so does one found only by its place in a playlist')
ok(find('Pressman').some((h) => h.kind === 'homework'), 'homework is found by its book')
const section = entries.find((e) => e.kind === 'section')!
ok(find(section.title).some((h) => h.kind === 'section' && h.to === '/course-planner?tab=sections'), `sections are found (${section.title})`)
ok(new Set(entries.map((e) => e.kind + e.key)).size === entries.length, 'every result has its own key')
ok(searchAll(emptyData(), 'COCOMO').length === 0, 'without the planner entries, search is as before')

// A question that is edited is found by its new words, not the old ones.
const data = emptyData()
data.questions = [{ id: 'q1', type: 'short', statement: 'Explain paging', subjectId: 'os', createdAt: '2026-12-22T00:00:00Z' } as any]
ok(searchAll(data, 'paging').some((h) => h.key === 'q1'), 'a question is found by its words')
const edited = { ...data, questions: [{ ...data.questions[0], statement: 'Explain thrashing' }] }
ok(searchAll(edited, 'thrashing').some((h) => h.key === 'q1') && !searchAll(edited, 'paging').some((h) => h.key === 'q1'), 'after an edit, by its new ones')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
