/**
 * A course with some of its lectures left out of the plan. The scheduler works in hours of what is left; everything saved
 * or shown (ticks, lecture lists) keeps the course's own hours, so leaving lectures out never marks them watched.
 */
export type Stretch = [from: number, to: number]

/** Where lectures end: `at(k)` is the hour lecture k ends, `pos(h)` how many lectures fit in h hours. */
export interface Geometry {
  n: number
  at: (k: number) => number
  pos: (h: number) => number
}

/** The given stretches in order, joined where they touch. */
export function joined(spans: Stretch[]): Stretch[] {
  const out: Stretch[] = []
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1]
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b)
    else if (b > a) out.push([a, b])
  }
  return out
}

/** Whatever of [0, total] the stretches do not cover. */
export function gaps(total: number, spans: Stretch[]): Stretch[] {
  const out: Stretch[] = []
  let at = 0
  for (const [a, b] of joined(spans)) {
    if (a - at > 0.02) out.push([at, a])
    at = Math.max(at, b)
  }
  if (total - at > 0.02) out.push([at, total])
  return out
}

export function keepOnly(g: Geometry, total: number, skip: Stretch[]) {
  const left = joined(skip)
  const keep = gaps(total, left)
  const toKept = (h: number) => h - left.reduce((n, [a, b]) => n + Math.max(0, Math.min(h, b) - a), 0)
  const ends: number[] = []
  let end = 0
  for (let k = 1; k <= g.n; k++) {
    const [a, b] = [g.at(k - 1), g.at(k)]
    const mid = (a + b) / 2
    if (left.some(([x, y]) => mid > x && mid < y)) continue
    end += b - a
    ends.push(end)
  }
  const geo: Geometry = {
    n: ends.length,
    at: (k) => (k <= 0 ? 0 : ends[Math.min(k, ends.length) - 1] ?? 0),
    pos: (h) => {
      const i = ends.findIndex((e) => h < e - 1e-9)
      if (i < 0) return ends.length
      const from = i ? ends[i - 1] : 0
      return i + Math.max(0, h - from) / Math.max(1e-9, ends[i] - from)
    },
  }
  return {
    hrs: keep.reduce((n, [a, b]) => n + b - a, 0),
    lecs: ends.length,
    geo,
    toKept,
    /** The course's own hours behind [from, to] of what is left. */
    pieces: (from: number, to: number): Stretch[] => {
      const out: Stretch[] = []
      let at = 0
      for (const [a, b] of keep) {
        const x = Math.max(from, at)
        const y = Math.min(to, at + b - a)
        if (y - x > 1e-6) out.push([a + x - at, a + y - at])
        at += b - a
      }
      return out
    },
  }
}
