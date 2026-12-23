/**
 * Section-wise study planning for the Course Planner.
 *
 * The lecture-based planner says how many lectures to watch each day. This module plans by section instead: every course
 * is split into its own sections (units, modules, topics), each section gets a study time from its length and a depth level
 * (skim, standard, deep), and the sections are laid over the days. By default the length is the primary book's pages (reading
 * time plus an allowance for the exercises); it can also come from the lecture video, or from both.
 * A long or deep section takes several days; several short sections share one day.
 *
 * Pure functions only: the Course Planner supplies the sections and the daily hours.
 */

export type Depth = 'skim' | 'standard' | 'deep'

export const DEPTHS: Depth[] = ['skim', 'standard', 'deep']

export const DEPTH_INFO: Record<Depth, { label: string; mult: number; hint: string }> = {
  skim: { label: 'Skim', mult: 0.6, hint: 'Read quickly and keep to the summaries: for sections you know or that carry few marks' },
  standard: { label: 'Standard', mult: 1, hint: 'Read once, with notes' },
  deep: { label: 'Deep', mult: 1.6, hint: 'Reread and work through the examples and problems: for hard or heavily examined sections' },
}

/** One section of a course. */
export interface SectionDef {
  /** Stable within the course (the homework unit's id). */
  id: string
  title: string
  /** The unit's own label, such as "OS Mod 03" or "Week 4". */
  label: string
  /** Lectures it covers, such as "L12–L19, L40–L44". Empty for a section the lectures do not teach. */
  lectures: string
  lectureCount: number
  /** Watch time at normal speed, hours (already divided by the playback speed). */
  lecHours: number
  /** Pages of the primary book to read for it. */
  pages: number
  /** Where to read, such as "pp. 32–39, 42–43". */
  pageText?: string
  /** Book problems and worked examples listed for it (shown only; the exercise allowance sets the time). */
  problems?: number
  examples?: number
  /** A note on where the primary book covers the section, and what it leaves out. */
  gap?: string
  /** The stretches of the course's video it teaches, in hours at normal speed. Missing when no lectures teach it. */
  spans?: [number, number][]
  /** The completion record covers this section. */
  autoDone?: boolean
}

export interface CourseDef {
  id: string
  name: string
  color: string
  examDate: string
  weight: number
  sections: SectionDef[]
}

export type Mix = 'together' | 'sequential' | 'exam_first'

/** What a section's time is built from. */
export type Basis = 'book' | 'lectures' | 'both'

export const BASIS_LABEL: Record<Basis, string> = {
  book: 'Primary book pages',
  lectures: 'Lecture video',
  both: 'Book and lectures',
}

/** How much of a course the Software Engineering sections cover. */
export type SeScope = 'syllabus' | 'book'

export interface SectionSettings {
  /** First day to plan from, "YYYY-MM-DD". Empty means today. */
  startDate: string
  /** Reading speed: minutes per book page. */
  minPerPage: number
  /** Where a section's time comes from. */
  basis: Basis
  /** Extra time for the book's examples and problems, as a percentage of the reading time. */
  exercisePct: number
  /** Software Engineering: only the syllabus topics, or every chapter of the book. */
  seScope: SeScope
  mix: Mix
  /** A section that is this close to done (hours) finishes today instead of leaving a sliver. */
  flexHrs: number
}

export interface SectionPrefs {
  depth: Record<string, Depth>
  /** Hours typed by the person for a section: replaces the estimate (before depth). */
  hours: Record<string, number>
  done: Record<string, boolean>
  /** The day a section without lectures was ticked, so today's list can keep showing it. */
  doneOn: Record<string, string>
  settings: SectionSettings
  /** Your pace per course, as a multiple of the standard estimate. Set only when you accept a suggestion. */
  pace: Record<string, number>
}

export const DEFAULT_SECTION_SETTINGS: SectionSettings = {
  startDate: '',
  minPerPage: 3,
  basis: 'book',
  exercisePct: 30,
  seScope: 'syllabus',
  mix: 'together',
  flexHrs: 0.25,
}

export const defaultSectionPrefs = (): SectionPrefs => ({
  depth: {},
  hours: {},
  done: {},
  doneOn: {},
  settings: { ...DEFAULT_SECTION_SETTINGS },
  pace: {},
})

/** Fill in what an older saved plan lacks. */
export function normalizeSectionPrefs(raw: Partial<SectionPrefs> | null | undefined): SectionPrefs {
  const d = defaultSectionPrefs()
  const saved = (raw?.settings ?? {}) as Partial<SectionSettings> & { includeBooks?: boolean }
  const settings: SectionSettings = { ...d.settings, ...saved }
  // The first version of the Sections tab had a "Count book reading" tick instead of a basis.
  if (!saved.basis && saved.includeBooks === false) settings.basis = 'lectures'
  delete (settings as SectionSettings & { includeBooks?: boolean }).includeBooks
  if (!BASIS_LABEL[settings.basis]) settings.basis = d.settings.basis
  if (settings.seScope !== 'syllabus' && settings.seScope !== 'book') settings.seScope = d.settings.seScope
  if (!Number.isFinite(settings.exercisePct) || settings.exercisePct < 0) settings.exercisePct = d.settings.exercisePct
  return {
    depth: { ...(raw?.depth ?? {}) },
    hours: { ...(raw?.hours ?? {}) },
    done: { ...(raw?.done ?? {}) },
    doneOn: { ...(raw?.doneOn ?? {}) },
    settings,
    pace: { ...(raw?.pace ?? {}) },
  }
}

export const sectionKey = (courseId: string, sectionId: string) => `${courseId}:${sectionId}`

/**
 * A section with lectures is done when the course's completion record covers them, so the Sections tab always agrees with
 * the Engineering timeline. A section no lecture teaches is done when ticked here.
 */
export const isSectionDone = (sec: SectionDef, key: string, prefs: SectionPrefs) =>
  sec.spans?.length ? !!sec.autoDone : prefs.done[key] ?? !!sec.autoDone

const round2 = (n: number) => Math.round(n * 100) / 100

const EPS = 1e-6

/** True when a course has book pages in at least one section. */
export const courseHasBook = (course: CourseDef) => course.sections.some((s) => s.pages > 0)

/**
 * The basis a course is planned on. A course with no book pages anywhere (for example a video-only course) falls back to
 * its lectures when the plan is by book, so it does not vanish from the plan.
 */
export function courseBasis(course: CourseDef, prefs: SectionPrefs): Basis {
  const b = prefs.settings.basis
  return b === 'book' && !courseHasBook(course) ? 'lectures' : b
}

export interface SectionTime {
  /** Hours before the depth level is applied (reading and exercises, lectures, or the typed hours). */
  base: number
  /** Hours to plan for the section. */
  hours: number
  depth: Depth
  typed: boolean
  /** Reading time for the pages (without the exercise allowance). */
  readingHours: number
  /** Time added for the book's examples and problems. */
  exerciseHours: number
  /** The basis the time was taken from. */
  basis: Basis
  /** The section has nothing to estimate from in this basis (no pages, or no lectures) and no typed hours. */
  empty: boolean
}

/**
 * The time a section takes: the basis (book reading with the exercise allowance, lecture hours, or both) × the depth, or the
 * typed hours × the depth. Pass the course's own basis from courseBasis; it defaults to the plan's.
 */
export function sectionTime(sec: SectionDef, key: string, prefs: SectionPrefs, basis: Basis = prefs.settings.basis): SectionTime {
  const depth = prefs.depth[key] ?? 'standard'
  const typedRaw = prefs.hours[key]
  const typed = typeof typedRaw === 'number' && Number.isFinite(typedRaw) && typedRaw > 0
  const readingHours = (sec.pages * Math.max(0, prefs.settings.minPerPage)) / 60
  const exerciseHours = readingHours * (Math.max(0, prefs.settings.exercisePct) / 100)
  const bookHours = readingHours + exerciseHours
  const est = basis === 'book' ? bookHours : basis === 'lectures' ? sec.lecHours : sec.lecHours + bookHours
  const base = typed ? typedRaw : est * (prefs.pace?.[key.slice(0, key.indexOf(':'))] ?? 1)
  return {
    base: round2(base),
    hours: round2(base * DEPTH_INFO[depth].mult),
    depth,
    typed,
    readingHours: round2(readingHours),
    exerciseHours: round2(exerciseHours),
    basis,
    empty: !typed && est <= EPS,
  }
}

/** Timed finished sections needed before a pace is suggested. */
export const PACE_SAMPLES = 3

/** The timer's mark for a sitting spent on a section. */
export const sectionTask = (key: string) => `section:${key}`

/**
 * How long your finished, timed sections took compared with the standard estimate for them (at their depth).
 * `ratio` is null until there are enough of them.
 */
export function sectionPace(course: CourseDef, prefs: SectionPrefs, sessions: { taskId?: string; minutes: number }[]): { samples: number; ratio: number | null } {
  const spent = new Map<string, number>()
  for (const s of sessions) if (s.taskId?.startsWith('section:')) spent.set(s.taskId, (spent.get(s.taskId) ?? 0) + s.minutes)
  const basis = courseBasis(course, prefs)
  const plain = { ...prefs, pace: {}, hours: {} }
  let samples = 0
  let actual = 0
  let expected = 0
  for (const sec of course.sections) {
    const key = sectionKey(course.id, sec.id)
    const min = spent.get(sectionTask(key))
    const est = sectionTime(sec, key, plain, basis).hours * 60
    if (!min || !est || !isSectionDone(sec, key, prefs)) continue
    samples++
    actual += min
    expected += est
  }
  const ratio = samples >= PACE_SAMPLES ? Math.round(Math.min(3, Math.max(0.4, actual / expected)) * 20) / 20 : null
  return { samples, ratio }
}

export type ChunkKind = 'whole' | 'start' | 'continue' | 'finish'

export interface DayItem {
  courseId: string
  sectionId: string
  /** Hours of this section planned today. */
  hours: number
  kind: ChunkKind
}

export interface PlanDay {
  date: string
  /** The day's capacity. */
  capacity: number
  hours: number
  items: DayItem[]
}

export interface SectionSpan {
  /** First and last day the section is worked on. */
  first: string
  last: string
  hours: number
  days: number
}

export interface CourseSummary {
  courseId: string
  /** Hours and sections not done when the plan was made (the plan covers all of them). */
  remainingHours: number
  remainingSections: number
  doneSections: number
  /** Sections not done that the basis gives no time to (no book pages, say): they are left out of the plan. */
  unplannedSections: number
  basis: Basis
  finish: string | null
  /** Days from the exam date to the finish (negative: the course is done that many days early). */
  lateDays: number | null
}

export interface SectionSchedule {
  days: PlanDay[]
  spans: Record<string, SectionSpan>
  courses: CourseSummary[]
  /** The day the last section finishes, or null when nothing is left. */
  finish: string | null
  totalHours: number
  /** True when the plan stopped at the day limit with work left (no capacity). */
  truncated: boolean
}

export interface ScheduleInput {
  courses: CourseDef[]
  prefs: SectionPrefs
  /** Hours available on a date. */
  capacity: (iso: string) => number
  today: string
  /** Hard stop so a plan with no capacity cannot loop forever. */
  maxDays?: number
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

interface Work {
  course: CourseDef
  queue: { sec: SectionDef; key: string; rem: number; total: number; started: boolean }[]
  pos: number
}

/**
 * Lays the sections that are not done over the days.
 * - "together": every course gets a share of each day by its weight; time a course cannot use goes to the others.
 * - "sequential": one course after another, in the order given.
 * - "exam_first": like sequential, but the earliest exam first.
 * A section is never started for a sliver of time, and a section within the flex of finishing is finished.
 */
export function scheduleSections(input: ScheduleInput): SectionSchedule {
  const { prefs, today } = input
  const flex = Math.max(0, prefs.settings.flexHrs)
  const minChunk = 0.25
  const maxDays = input.maxDays ?? 900
  const start = prefs.settings.startDate && prefs.settings.startDate > today ? prefs.settings.startDate : today

  let courses = input.courses
  if (prefs.settings.mix === 'exam_first') {
    courses = [...courses].sort((a, b) => (a.examDate || '9999-12-31').localeCompare(b.examDate || '9999-12-31'))
  }

  const works: Work[] = courses.map((course) => ({
    course,
    pos: 0,
    queue: course.sections
      .map((sec) => ({ sec, key: sectionKey(course.id, sec.id) }))
      .filter((s) => !isSectionDone(s.sec, s.key, prefs))
      .map((s) => {
        const hours = sectionTime(s.sec, s.key, prefs, courseBasis(course, prefs)).hours
        return { ...s, rem: hours, total: hours, started: false }
      })
      .filter((s) => s.total > EPS),
  }))

  const days: PlanDay[] = []
  const spans: Record<string, SectionSpan> = {}
  const finishOf: Record<string, string> = {}

  const touch = (courseKey: string, date: string, hours: number) => {
    const s = spans[courseKey]
    if (!s) spans[courseKey] = { first: date, last: date, hours, days: 1 }
    else {
      if (s.last !== date) s.days++
      s.last = date
      s.hours += hours
    }
  }

  // slack: how much a day may run over its hours in total, so that a section within the flex of finishing finishes today
  const consume = (w: Work, budget: number, date: string, items: DayItem[], slack: { v: number }): number => {
    let left = budget
    let taken = 0
    while (left > EPS && w.pos < w.queue.length) {
      const cur = w.queue[w.pos]
      const fits = cur.rem <= left + EPS
      const flexFit = !fits && cur.rem - left <= slack.v + EPS
      const finishes = fits || flexFit
      if (!cur.started && left < minChunk && !finishes) break
      if (flexFit) slack.v -= cur.rem - left
      const take = finishes ? cur.rem : left
      const kind: ChunkKind = finishes ? (cur.started ? 'finish' : 'whole') : cur.started ? 'continue' : 'start'
      items.push({ courseId: w.course.id, sectionId: cur.sec.id, hours: round2(take), kind })
      touch(cur.key, date, take)
      taken += take
      cur.started = true
      cur.rem -= take
      left = Math.max(0, left - take)
      if (finishes) {
        w.pos++
        finishOf[w.course.id] = date
      } else {
        left = 0
      }
    }
    return taken
  }

  const anyLeft = () => works.some((w) => w.pos < w.queue.length)
  let truncated = false
  let date = start
  for (let n = 0; n < maxDays && anyLeft(); n++, date = addDays(date, 1)) {
    const cap = Math.max(0, input.capacity(date))
    if (cap <= EPS) continue
    const items: DayItem[] = []
    const slack = { v: flex }
    let used = 0
    if (prefs.settings.mix === 'together') {
      let pool = cap
      for (let pass = 0; pass < 6 && pool > EPS; pass++) {
        const active = works.filter((w) => w.pos < w.queue.length)
        if (!active.length) break
        const totalW = active.reduce((a, w) => a + Math.max(0.01, w.course.weight), 0)
        let spent = 0
        for (const w of active) spent += consume(w, (pool * Math.max(0.01, w.course.weight)) / totalW, date, items, slack)
        pool = Math.max(0, pool - spent)
        used += spent
        if (spent <= EPS) break
      }
    } else {
      let pool = cap
      for (const w of works) {
        if (pool <= EPS) break
        const spent = consume(w, pool, date, items, slack)
        pool = Math.max(0, pool - spent)
        used += spent
      }
    }
    if (items.length) {
      // Merge a course's repeated chunks of one section (from the passes) into one line.
      const merged: DayItem[] = []
      for (const it of items) {
        const prev = merged.find((m) => m.courseId === it.courseId && m.sectionId === it.sectionId)
        if (prev) {
          prev.hours = round2(prev.hours + it.hours)
          prev.kind = prev.kind === 'start' || prev.kind === 'whole' ? (it.kind === 'finish' || it.kind === 'whole' ? 'whole' : 'start') : it.kind
        } else merged.push({ ...it })
      }
      days.push({ date, capacity: round2(cap), hours: round2(used), items: merged })
    }
  }
  if (anyLeft()) truncated = true

  const summaries: CourseSummary[] = input.courses.map((course) => {
    const w = works.find((x) => x.course.id === course.id)!
    const remaining = w.queue.reduce((a, s) => a + s.total, 0)
    const finish = w.pos >= w.queue.length && w.queue.length ? finishOf[course.id] ?? null : null
    const basis = courseBasis(course, prefs)
    const open = course.sections.filter((s) => !isSectionDone(s, sectionKey(course.id, s.id), prefs))
    const doneCount = course.sections.length - open.length
    return {
      courseId: course.id,
      basis,
      unplannedSections: open.filter((s) => sectionTime(s, sectionKey(course.id, s.id), prefs, basis).empty).length,
      remainingHours: round2(remaining),
      remainingSections: w.queue.length,
      doneSections: doneCount,
      finish,
      lateDays: finish && course.examDate ? daysBetween(course.examDate, finish) : null,
    }
  })
  const finishes = summaries.map((s) => s.finish).filter((f): f is string => !!f)
  return {
    days,
    spans: Object.fromEntries(Object.entries(spans).map(([k, v]) => [k, { ...v, hours: round2(v.hours) }])),
    courses: summaries,
    finish: truncated || !finishes.length ? null : finishes.sort().at(-1) ?? null,
    totalHours: round2(summaries.reduce((a, s) => a + s.remainingHours, 0)),
    truncated,
  }
}
