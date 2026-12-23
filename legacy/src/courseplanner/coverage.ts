/**
 * The one record of what has been done in each course, read by the Engineering timeline, the Sections tab, the Classroom
 * and the progress figures. Positions are hours into the course's lecture videos at normal speed.
 *
 * `base` is where the course already was when the current schedule started (the plan's `doneHrs`); `spans` are the
 * stretches ticked since, each with the day it was ticked ('' when unknown, so it is not logged as study time).
 */
export type Span = [from: number, to: number, on: string]

export interface CourseWatch {
  base: number
  spans: Span[]
}

/** Shorter than this (about a minute) is rounding, not unwatched video. */
const TOL = 0.02
const SLIVER = 0.001

/** [a, b] with every given stretch removed. */
function without(a: number, b: number, taken: readonly (readonly [number, number, ...unknown[]])[]): [number, number][] {
  let pieces: [number, number][] = [[a, b]]
  for (const [c, d] of taken) {
    pieces = pieces.flatMap(([x, y]): [number, number][] =>
      d <= x || c >= y ? [[x, y]] : [...(c > x ? [[x, c] as [number, number]] : []), ...(d < y ? [[d, y] as [number, number]] : [])])
  }
  return pieces.filter(([x, y]) => y - x > SLIVER)
}

const sorted = (spans: Span[]) => spans.sort((u, v) => u[0] - v[0])
const length = (pieces: [number, number][]) => pieces.reduce((n, [x, y]) => n + (y - x), 0)
const all = (w: CourseWatch): Span[] => (w.base > 0 ? [[0, w.base, ''], ...w.spans] : w.spans)

/** Hours of [a, b] that are done. */
export function coveredHrs(w: CourseWatch, a: number, b: number): number {
  return b <= a ? 0 : b - a - length(without(a, b, all(w)))
}

export function isCovered(w: CourseWatch, a: number, b: number): boolean {
  if (b - a <= SLIVER) return false
  return coveredHrs(w, a, b) >= Math.max(b - a - TOL, (b - a) / 2)
}

/** The record with [a, b] done on `on`. Returns the same object when nothing was new. */
export function markDone(w: CourseWatch, a: number, b: number, on: string): CourseWatch {
  const fresh = without(a, b, all(w))
  if (!fresh.length) return w
  return { base: w.base, spans: sorted([...w.spans, ...fresh.map(([x, y]): Span => [x, y, on])]) }
}

/** The record with [a, b] not done. Unticking inside the starting point lowers it and keeps the rest as done. */
export function markNotDone(w: CourseWatch, a: number, b: number): CourseWatch {
  let { base, spans } = w
  if (a < base) {
    if (base > b + SLIVER) spans = [...spans, [b, base, '']]
    base = a
  }
  return { base, spans: sorted(spans.flatMap(([x, y, on]) => without(x, y, [[a, b]]).map(([p, q]): Span => [p, q, on]))) }
}

/** Study hours per day from the ticks, each stretch counted once. */
export function hoursByDate(w: CourseWatch): Map<string, number> {
  const out = new Map<string, number>()
  // Spans only ever hold hours that were not done when ticked, so `base` moving past them later must not hide them.
  const seen: Span[] = []
  for (const [a, b, on] of [...w.spans].sort((u, v) => u[2].localeCompare(v[2]))) {
    const n = length(without(a, b, seen))
    seen.push([a, b, on])
    if (on && n > 0) out.set(on, (out.get(on) ?? 0) + n)
  }
  return new Map([...out].sort())
}
