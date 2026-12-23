/**
 * Which points of a model answer a written answer may have left out. It compares words, not meaning, so the result is
 * advice to check, never a mark. Everything happens in the browser.
 */
import { plainText } from './text'

export interface MissedPoint { text: string; words: string[] }

const STOP = new Set(
  ('a an and are as at be been but by can cannot could did do does each for from had has have how if in into is it its may might more most must no not of on one only or other our should so some such than that the their them then there these they this those to too two was we were what when where which while who why will with would you your also because between both during every first second three four five after before using used use given same new any all another over under without within').split(' '),
)

/** A rough stem, so "schedule", "scheduling" and "schedules" count as one word. */
const stem = (w: string) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(?<!s)s$/, '') : w).slice(0, 6)

const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w))

const stems = (s: string) => new Set(words(s).map(stem))

/** Bullet lines and sentences. A line that only introduces a list is left out. */
function points(reference: string): string[] {
  return reference
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)
    .map((l) => plainText(l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')).trim())
    .filter((l) => !l.endsWith(':') && stems(l).size >= 3)
}

/** Null when there is too little on either side to compare. */
export function comparePoints(reference: string, answer: string): { total: number; missing: MissedPoint[] } | null {
  const written = stems(answer)
  const list = points(reference)
  if (written.size < 3 || !list.length) return null
  const missing: MissedPoint[] = []
  for (const text of list) {
    const need = [...new Map(words(text).map((w) => [stem(w), w])).entries()]
    const absent = need.filter(([s]) => !written.has(s))
    if (absent.length * 2 > need.length) missing.push({ text, words: absent.slice(0, 4).map(([, w]) => w) })
  }
  return { total: list.length, missing }
}
