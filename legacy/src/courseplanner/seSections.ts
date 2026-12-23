/**
 * Software Engineering sections for the Sections tab, taken from the primary book (Pressman, 7th ed.): either the syllabus
 * topics of the syllabus study plan, or every chapter and appendix. The data holds references only (page ranges, example
 * labels and problem numbers); scripts/extract-se-book.py builds it from the two plan PDFs.
 */
import seBook from '../data/seBook.json'
import type { SectionDef, SeScope } from './sections'

interface Row { title: string; pages: number[]; examples: string[]; problems: string[] }

/**
 * The NPTEL lectures (Prof. Rajib Mall, L1–L60) that teach each syllabus topic. Approximate: matched from the weekly topic
 * lists, used only when the plan's time includes lecture video. Topics not listed here have no lectures.
 */
export const SE_TOPIC_LECTURES: Record<string, [number, number][]> = {
  '1.1': [[1, 5]],
  '1.2': [[6, 11]],
  '1.3': [[12, 13]],
  '1.4': [[14, 15]],
  '2.1': [[16, 18]],
  '3.1': [[19, 20], [41, 42]],
  '3.2': [[21, 22]],
  '2.3': [[23, 25]],
  '3.3': [[26, 30]],
  '2.2': [[31, 40]],
  '4.1': [[43, 45]],
  '4.2': [[46, 60]],
}

/** Pages counted once, even where two readings share one. */
function pageSet(rows: Row[]): number[] {
  const s = new Set<number>()
  rows.forEach((r) => { for (let p = r.pages[0]; p <= r.pages[1]; p++) s.add(p) })
  return [...s].sort((a, b) => a - b)
}

/** "pp. 32–39, 42–43" */
function pageText(pages: number[]): string {
  const ranges: [number, number][] = []
  pages.forEach((p) => {
    const last = ranges[ranges.length - 1]
    if (last && p === last[1] + 1) last[1] = p
    else ranges.push([p, p])
  })
  return ranges.length ? `pp. ${ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ')}` : ''
}

const count = (rows: Row[], key: 'problems' | 'examples') => new Set(rows.flatMap((r) => r[key])).size

export interface SeInput {
  scope: SeScope
  /** Watch hours (at the plan's speed) of lectures a to b inclusive. */
  lectureHours: (a: number, b: number) => number
  /** The stretch of video that lectures a to b take up, in hours at normal speed. */
  span: (a: number, b: number) => [number, number]
  /** True when the completion record covers that stretch. */
  covered: (from: number, to: number) => boolean
}

/** The book problems listed for a syllabus topic's section ("pr_1.1"). */
export function seProblemIds(sectionId: string): string[] {
  const t = seBook.topics.find((x) => `pr_${x.id}` === sectionId)
  return [...new Set((t?.rows as Row[] | undefined)?.flatMap((r) => r.problems) ?? [])]
}

export function buildSeSections({ scope, lectureHours, span, covered }: SeInput): SectionDef[] {
  if (scope === 'book') {
    return seBook.chapters.map((c) => {
      const rows = c.rows as Row[]
      const pages = pageSet(rows)
      const name = c.kind === 'appendix' ? `Appendix ${c.num}` : `Chapter ${c.num}`
      return {
        id: `pr_${c.kind === 'appendix' ? 'app' : 'ch'}${c.num}`,
        title: `${name} · ${c.title}`,
        label: name,
        lectures: '',
        lectureCount: 0,
        lecHours: 0,
        pages: pages.length,
        pageText: pageText(pages),
        problems: count(rows, 'problems'),
        examples: count(rows, 'examples'),
      }
    })
  }
  return seBook.topics.map((t) => {
    const rows = t.rows as Row[]
    const pages = pageSet(rows)
    const lec = SE_TOPIC_LECTURES[t.id] ?? []
    const spans = lec.map(([a, b]) => span(a, b))
    return {
      id: `pr_${t.id}`,
      title: `${t.id} ${t.title}`,
      label: `Unit ${t.unit}`,
      lectures: lec.map(([a, b]) => `L${a}–L${b}`).join(', '),
      lectureCount: lec.reduce((n, [a, b]) => n + (b - a + 1), 0),
      lecHours: lec.reduce((n, [a, b]) => n + lectureHours(a, b), 0),
      pages: pages.length,
      pageText: pageText(pages),
      problems: count(rows, 'problems'),
      examples: count(rows, 'examples'),
      gap: t.note,
      spans,
      autoDone: spans.length > 0 && spans.every(([a, b]) => covered(a, b)),
    }
  })
}
