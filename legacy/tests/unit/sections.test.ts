// Section-wise planning: the time of a section, and the scheduler that lays sections over the days.
import {
  defaultSectionPrefs, normalizeSectionPrefs, scheduleSections, sectionKey, sectionTime, isSectionDone, courseBasis,
  type CourseDef, type SectionDef,
} from '../../src/courseplanner/sections'
import { buildSeSections } from '../../src/courseplanner/seSections'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } }
const near = (a: number, b: number, eps = 0.011) => Math.abs(a - b) <= eps

const sec = (id: string, lecHours: number, pages = 0, extra: Partial<SectionDef> = {}): SectionDef =>
  ({ id, title: id, label: id, lectures: '', lectureCount: 1, lecHours, pages, ...extra })
const course = (id: string, secs: SectionDef[], extra: Partial<CourseDef> = {}): CourseDef =>
  ({ id, name: id, color: '#fff', examDate: '', weight: 1, sections: secs, ...extra })

// --- time of a section
{
  const p = defaultSectionPrefs()
  p.settings.basis = 'both'
  p.settings.exercisePct = 0
  const s = sec('a', 2, 30)
  const k = sectionKey('c', 'a')
  let t = sectionTime(s, k, p)
  ok(near(t.hours, 3.5), `standard = 2h video + 30 pages x 3 min = 3.5h, got ${t.hours}`)
  p.depth[k] = 'skim'
  ok(near(sectionTime(s, k, p).hours, 2.1), 'skim = 0.6 x 3.5')
  p.depth[k] = 'deep'
  ok(near(sectionTime(s, k, p).hours, 5.6), 'deep = 1.6 x 3.5')
  p.settings.basis = 'lectures'
  ok(near(sectionTime(s, k, p).hours, 3.2), 'deep, lectures only = 1.6 x 2')
  p.hours[k] = 4
  t = sectionTime(s, k, p)
  ok(t.typed && near(t.hours, 6.4), 'typed hours are scaled by depth')
  ok(isSectionDone(sec('x', 1, 0, { autoDone: true }), 'c:x', p), 'auto done')
  p.done['c:x'] = false
  ok(!isSectionDone(sec('x', 1, 0, { autoDone: true }), 'c:x', p), 'an untick beats auto done')
  const n = normalizeSectionPrefs({ depth: { a: 'deep' } } as never)
  ok(n.settings.minPerPage === 3 && n.depth.a === 'deep', 'old saves get defaults')
}

// --- scheduler
const flat = (h: number) => () => h
const lecturePrefs = () => { const p = defaultSectionPrefs(); p.settings.basis = 'lectures'; return p }
function totalPlanned(plan: ReturnType<typeof scheduleSections>) { return plan.days.reduce((a, d) => a + d.hours, 0) }
{
  const c = course('c', [sec('a', 3), sec('b', 5), sec('c', 2)])
  const prefs = lecturePrefs()
  const plan = scheduleSections({ courses: [c], prefs, capacity: flat(2), today: '2026-12-21' })
  ok(near(totalPlanned(plan), 10, 0.05), `all 10h planned, got ${totalPlanned(plan)}`)
  ok(plan.days.every((d) => d.hours <= d.capacity + 0.26), 'a day never exceeds its capacity (beyond the flex)')
  ok(plan.days[0].date === '2026-12-21', 'starts on the start day')
  ok(plan.finish !== null && plan.truncated === false, 'finishes')
  ok(plan.days.length >= 5 && plan.days.length <= 6, `10h at 2h/day takes about 5 days, got ${plan.days.length}`)
  ok(plan.spans['c:b'].days >= 2, 'a 5h section spans several days')
  // order: a before b before c
  ok(plan.spans['c:a'].last <= plan.spans['c:b'].first, 'sections run in order')
}
{
  // depth changes the length of the plan
  const c = course('c', [sec('a', 4), sec('b', 4)])
  const slow = lecturePrefs(); slow.depth['c:a'] = 'deep'; slow.depth['c:b'] = 'deep'
  const fast = lecturePrefs(); fast.depth['c:a'] = 'skim'; fast.depth['c:b'] = 'skim'
  const ps = scheduleSections({ courses: [c], prefs: slow, capacity: flat(2), today: '2026-12-21' })
  const pf = scheduleSections({ courses: [c], prefs: fast, capacity: flat(2), today: '2026-12-21' })
  ok(near(ps.totalHours, 12.8) && near(pf.totalHours, 4.8), 'deep 12.8h, skim 4.8h')
  ok(ps.finish! > pf.finish!, 'deep finishes later than skim')
}
{
  // done sections are left out, and the rest still add up
  const c = course('c', [sec('a', 3), sec('b', 3), sec('c', 3, 0, { autoDone: true })])
  const prefs = lecturePrefs(); prefs.done['c:a'] = true
  const plan = scheduleSections({ courses: [c], prefs, capacity: flat(3), today: '2026-12-21' })
  ok(near(totalPlanned(plan), 3, 0.05) && plan.courses[0].doneSections === 2 && plan.courses[0].remainingSections === 1, 'done sections are skipped')
}
{
  // several courses share each day, and nothing is lost
  const a = course('a', [sec('a1', 4), sec('a2', 4)])
  const b = course('b', [sec('b1', 2)])
  const plan = scheduleSections({ courses: [a, b], prefs: lecturePrefs(), capacity: flat(3), today: '2026-12-21' })
  ok(near(totalPlanned(plan), 10, 0.05), 'both courses fully planned')
  ok(plan.days[0].items.some((i) => i.courseId === 'a') && plan.days[0].items.some((i) => i.courseId === 'b'), 'day one has both courses')
  const sb = scheduleSections({ courses: [a, b], prefs: { ...lecturePrefs(), settings: { ...lecturePrefs().settings, mix: 'sequential' } }, capacity: flat(3), today: '2026-12-21' })
  ok(sb.days[0].items.every((i) => i.courseId === 'a'), 'sequential: first course alone on day one')
  ok(sb.spans['a:a2'].last <= sb.spans['b:b1'].first, 'sequential: b after a')
  const ex = scheduleSections({
    courses: [course('late', [sec('x', 3)], { examDate: '2027-02-01' }), course('soon', [sec('y', 3)], { examDate: '2027-01-05' })],
    prefs: { ...lecturePrefs(), settings: { ...lecturePrefs().settings, mix: 'exam_first' } },
    capacity: flat(3), today: '2026-12-21',
  })
  ok(ex.days[0].items[0].courseId === 'soon', 'exam first: the earlier exam goes first')
}
{
  // rest days and varying capacity
  const c = course('c', [sec('a', 6)])
  const cap = (iso: string) => (iso === '2026-12-22' ? 0 : 3)
  const plan = scheduleSections({ courses: [c], prefs: lecturePrefs(), capacity: cap, today: '2026-12-21' })
  ok(!plan.days.some((d) => d.date === '2026-12-22'), 'a rest day gets nothing')
  ok(plan.days.length === 2 && plan.days[1].date === '2026-12-23', 'work resumes after the rest day')
  // never starts a section for a sliver
  const c2 = course('c', [sec('a', 2.9), sec('b', 3)])
  const p2 = scheduleSections({ courses: [c2], prefs: lecturePrefs(), capacity: flat(3), today: '2026-12-21' })
  ok(p2.days[0].items.length === 1 || p2.days[0].items[1].hours >= 0.25 - 1e-9, 'no sliver starts')
  // start date later than today
  const p3 = scheduleSections({ courses: [c], prefs: { ...lecturePrefs(), settings: { ...lecturePrefs().settings, startDate: '2027-01-10' } }, capacity: flat(3), today: '2026-12-21' })
  ok(p3.days[0].date === '2027-01-10', 'start date later than today is used')
  // no capacity at all: stops instead of looping
  const p4 = scheduleSections({ courses: [c], prefs: lecturePrefs(), capacity: flat(0), today: '2026-12-21', maxDays: 50 })
  ok(p4.truncated && p4.finish === null && p4.days.length === 0, 'zero capacity truncates')
  // exam lateness
  const p5 = scheduleSections({ courses: [course('c', [sec('a', 6)], { examDate: '2026-12-21' })], prefs: lecturePrefs(), capacity: flat(3), today: '2026-12-21' })
  ok(p5.courses[0].lateDays === 1, `finishes a day after the exam, got ${p5.courses[0].lateDays}`)
}
{
  // many odd-sized sections over several courses: the days add up to the total and never run over by more than the flex
  const mk = (id: string, n: number, base: number) => course(id, Array.from({ length: n }, (_, i) => sec(`s${i}`, base + ((i * 7) % 5) * 0.37, i % 3 ? 12 : 0)))
  const cs = [mk('a', 12, 1.3), mk('b', 9, 2.1), mk('c', 15, 0.8)]
  for (const mix of ['together', 'sequential'] as const) {
    const prefs = defaultSectionPrefs(); prefs.settings.basis = 'both'; prefs.settings.mix = mix
    const plan = scheduleSections({ courses: cs, prefs, capacity: (iso) => (iso.endsWith('5') ? 0 : 4.5), today: '2026-12-21' })
    ok(plan.truncated === false && plan.finish !== null, `${mix}: finishes`)
    ok(near(totalPlanned(plan), plan.totalHours, 0.2), `${mix}: days add up to the total (${totalPlanned(plan)} vs ${plan.totalHours})`)
    ok(plan.days.every((d) => d.hours <= d.capacity + prefs.settings.flexHrs + 1e-6), `${mix}: a day runs over by at most the flex`)
    ok(plan.days.every((d) => near(d.items.reduce((a, i) => a + i.hours, 0), d.hours, 0.03)), `${mix}: a day's lines add up to the day`)
    ok(cs.every((c) => plan.courses.find((x) => x.courseId === c.id)!.finish !== null), `${mix}: every course finishes`)
  }
}
// --- book basis
{
  const p = defaultSectionPrefs()
  ok(p.settings.basis === 'book' && p.settings.exercisePct === 30 && p.settings.seScope === 'syllabus', 'book basis is the default')
  const t = sectionTime(sec('a', 9, 20), 'c:a', p)
  ok(near(t.hours, 1.3) && near(t.readingHours, 1) && near(t.exerciseHours, 0.3), `20 pages = 1h + 30%, lectures ignored (got ${t.hours})`)
  ok(sectionTime(sec('b', 2, 0), 'c:b', p).empty, 'a section without pages is empty on the book basis')
  const mixed = course('c', [sec('a', 9, 20), sec('b', 2, 0)])
  const videoOnly = course('v', [sec('x', 2, 0)])
  ok(courseBasis(mixed, p) === 'book' && courseBasis(videoOnly, p) === 'lectures', 'a course with no pages at all uses its lectures')
  const plan = scheduleSections({ courses: [mixed, videoOnly], prefs: p, capacity: flat(2), today: '2026-12-21' })
  ok(plan.courses[0].unplannedSections === 1 && plan.courses[0].remainingSections === 1 && near(plan.totalHours, 3.3), 'empty sections are left out and counted')
  p.hours['c:b'] = 1
  ok(!sectionTime(mixed.sections[1], 'c:b', p).empty, 'typed hours bring an empty section back')
  ok(normalizeSectionPrefs({ settings: { includeBooks: false } } as never).settings.basis === 'lectures', 'an old lectures-only save stays lectures only')
  ok(normalizeSectionPrefs({ settings: { includeBooks: true } } as never).settings.basis === 'book', 'other old saves move to the book basis')
}

// --- Software Engineering from the book
{
  const input = {
    lectureHours: (a: number, b: number) => (b - a + 1) * 0.5,
    span: (a: number, b: number): [number, number] => [(a - 1) * 0.5, b * 0.5],
    covered: (_from: number, to: number) => to <= 5.5,
  }
  const syl = buildSeSections({ scope: 'syllabus', ...input })
  const sum = (xs: SectionDef[], k: 'problems' | 'examples' | 'pages' | 'lecHours') => xs.reduce((a, s) => a + (s[k] ?? 0), 0)
  ok(syl.length === 18, `18 syllabus topics (got ${syl.length})`)
  ok(sum(syl, 'problems') === 296 && sum(syl, 'examples') === 91, `296 problems and 91 examples (got ${sum(syl, 'problems')}, ${sum(syl, 'examples')})`)
  ok(sum(syl, 'pages') === 572, `572 pages, each counted once in its topic (got ${sum(syl, 'pages')})`)
  ok(near(sum(syl, 'lecHours'), 30), 'the topics cover all 60 NPTEL lectures exactly once')
  ok(syl.filter((s) => s.autoDone).map((s) => s.id).join() === 'pr_1.1,pr_1.2', 'watched lectures mark their topics done')
  const book = buildSeSections({ scope: 'book', ...input })
  ok(book.length === 34 && sum(book, 'problems') === 385 && sum(book, 'examples') === 116, `whole book: 34 sections, 385 problems, 116 examples (got ${book.length}, ${sum(book, 'problems')}, ${sum(book, 'examples')})`)
  ok(new Set([...syl, ...book].map((s) => s.id)).size === syl.length + book.length, 'ids are unique')
  ok(syl[0].pageText!.startsWith('pp. '), 'page ranges are written out')
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
