/**
 * Carries ticks on Abdul Bari's course over to its real lecture lengths. Ticks are saved as hours into the course. Until
 * 23 Dec 2026 his Udemy part was planned as 66.67 h with every lecture of a section equally long; it is really 56.85 h.
 * Each old lecture that was ticked is found in the new list, so what was watched stays watched, on the day it was ticked.
 */
import { AB_UDEMY, OLD_COUNTS, OLD_MOVED } from './abUdemy'
import type { CourseWatch, Span } from './coverage'

interface Place { section: number; from: number; to: number; at: number }

/** The Udemy lectures of a plan, in hours, by their real lengths. `at` is the place in the section, from 1. */
export function udemyPlaces(skipBasics: boolean, overlap: boolean): Place[] {
  const out: Place[] = []
  let sec = 0
  AB_UDEMY.forEach(([, lectures], s) => {
    if ((skipBasics && s < 3) || (!overlap && s >= 22)) return
    lectures.forEach(([, seconds], k) => { out.push({ section: s + 1, at: k + 1, from: sec / 3600, to: (sec += seconds) / 3600 }) })
  })
  return out
}

/** The same lectures as they were planned before: each section its share of a rounded total, spread evenly. */
function oldPlaces(skipBasics: boolean, overlap: boolean): { hours: number; list: Place[] } {
  const hours = Number((66.67 - (skipBasics ? 4.75 : 0) + (overlap ? 9.33 : 0)).toFixed(2))
  const used = AB_UDEMY.map(([, l], s) => ({ s, sec: l.reduce((n, x) => n + x[1], 0), count: OLD_COUNTS[s] ?? l.length })).filter(({ s }) => (s >= 3 || !skipBasics) && (s < 22 || overlap))
  const total = used.reduce((n, x) => n + x.sec, 0)
  const list: Place[] = []
  let start = 0
  for (const { s, sec, count } of used) {
    const share = (sec / total) * hours
    for (let k = 0; k < count; k++) list.push({ section: s + 1, at: k + 1, from: start + (share * k) / count, to: start + (share * (k + 1)) / count })
    start += share
  }
  return { hours, list }
}

const round = (h: number) => Math.round(h * 1e6) / 1e6
const NEAR = 1e-5

/** `algoHours` is the length of the YouTube part, which did not change. */
export function exactTicks(watch: CourseWatch, skipBasics: boolean, overlap: boolean, algoHours: number): CourseWatch {
  const old = oldPlaces(skipBasics, overlap)
  const now = udemyPlaces(skipBasics, overlap)
  const nowHours = now[now.length - 1].to
  const find = new Map(now.map((p) => [`${p.section}-${p.at}`, p]))
  const blocks = old.list.map((p) => {
    const went = (OLD_MOVED[`${p.section}-${p.at}`] ?? [p.at]).map((k) => find.get(`${p.section}-${k}`)!)
    return { ...p, went }
  })
  // Lectures that were in no earlier list: a tick that runs over the place where one now is covers it too.
  const known = new Set(blocks.flatMap((b) => b.went))
  const covers = (list: [number, number][], p: Place) => list.some(([a, b]) => a <= p.from + NEAR && b >= p.to - NEAR)

  const carry = (from: number, to: number): [number, number][] => {
    const parts: [number, number][] = []
    for (const b of blocks) {
      const x = Math.max(from, b.from)
      const y = Math.min(to, b.to)
      if (y - x < NEAR || !b.went.length) continue
      const start = b.went[0].from
      const size = b.went[b.went.length - 1].to - start
      parts.push([start + ((x - b.from) / (b.to - b.from)) * size, start + ((y - b.from) / (b.to - b.from)) * size])
    }
    now.forEach((p, i) => {
      if (known.has(p) || !i) return
      let next = i + 1
      while (next < now.length && !known.has(now[next])) next++
      // After the last Udemy lecture, the tick has to reach the end of the part.
      const beyond = now[next] ? covers(parts, now[next]) : to >= old.hours - NEAR
      if (beyond && covers(parts, now[i - 1])) parts.push([p.from, p.to])
    })
    if (to > old.hours + NEAR) {
      const shift = nowHours - old.hours
      parts.push([Math.max(from, old.hours) + shift, Math.min(to, old.hours + algoHours) + shift])
    }
    const out: [number, number][] = []
    for (const [a, b] of parts.sort((u, v) => u[0] - v[0])) {
      const last = out[out.length - 1]
      if (last && a <= last[1] + NEAR) last[1] = Math.max(last[1], b)
      else out.push([a, b])
    }
    return out.map(([a, b]) => [round(a), round(b)])
  }

  const spans: Span[] = watch.spans.flatMap(([a, b, on]) => carry(a, b).map(([x, y]): Span => [x, y, on]))
  let base = 0
  if (watch.base > 0) for (const [x, y] of carry(0, watch.base)) { if (x <= base + NEAR) base = y; else spans.push([x, y, '']) }
  return { base, spans: spans.sort((u, v) => u[0] - v[0]) }
}
