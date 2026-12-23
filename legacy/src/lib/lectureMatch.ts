/** Which of your video files is which lecture: by number and name, for you to check before it is saved. */
import { lectureName } from './classroom'

export interface MatchLecture {
  id: string
  title: string
  sec: number
  /** The section it is listed under, such as "Udemy 5. Recursion". */
  section?: string
  /** Its length is only its section's average. */
  approx?: boolean
}

const VIDEO = /\.(mp4|m4v|mkv|webm|mov|ogv)$/i
export const isVideo = (path: string) => VIDEO.test(path)

/** A video whose length is this far from the lecture's is probably the wrong one. An average length flags nothing. */
export function lengthDiffers(sec: number, actual: number, approx?: boolean): boolean {
  return !approx && sec > 0 && actual > 0 && Math.abs(actual - sec) > Math.max(75, sec * 0.08)
}

// "001 - ", "Lecture 90", "L91": a number at the start. "1.5.1 ..." numbers a topic, so it stays part of the name.
const NUMBER = /^\s*(?:(?:lecture|lect|lec|video|l)\s*[-_.#]?\s*)?0*(\d{1,4})(?![\dp]|\.\d)(?:\s*[-_.):]+\s*|\s+|$)/i
const NOISE = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'in', 'on', 'for', 'with', 'neso', 'academy', 'lecture', 'lect', 'lec', 'video', '360p', '480p', '720p', '1080p', 'hd'])
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !NOISE.has(w)))

function read(name: string): { num?: number; words: Set<string> } {
  const m = NUMBER.exec(name)
  return { num: m ? Number(m[1]) : undefined, words: words(m ? name.slice(m[0].length) : name) }
}

/** How much of the two names is shared, 0 to 1. */
function alike(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let both = 0
  for (const w of a) if (b.has(w)) both++
  return (2 * both) / (a.size + b.size)
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(VIDEO, '')
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

/** A Udemy lecture's id: its section, then its own part. */
const UDEMY = /^U(\d+)-\w+$/

/** Udemy: the folder says the section; in it the file's name says the lecture, or the order of the files where names do not. */
function matchBySection(lectures: MatchLecture[], paths: string[], out: Record<string, string>): void {
  const sections = new Map<string, { name: string; ids: string[]; words: Set<string>[] }>()
  for (const l of lectures) {
    const m = UDEMY.exec(l.id)
    if (!m) continue
    const s = sections.get(m[1]) ?? { name: l.section?.replace(/^Udemy \d+\.\s*/, '') ?? l.title.replace(/, lecture \d+$/i, ''), ids: [], words: [] }
    // Its place is its place in the list: an id only says where the lecture was first listed.
    s.ids.push(l.id)
    s.words.push(/, lecture \d+$/i.test(l.title) ? new Set() : words(l.title.replace(/^\d+\.\s+/, '')))
    sections.set(m[1], s)
  }
  const folders = new Map<string, string[]>()
  for (const p of paths) if (p.includes('/')) { const dir = p.slice(0, p.lastIndexOf('/')); folders.set(dir, [...(folders.get(dir) ?? []), p]) }
  const taken = new Set<string>()
  for (const [dir, files] of [...folders].sort((a, b) => byName(a[0], b[0]))) {
    const own = dir.slice(dir.lastIndexOf('/') + 1)
    const numbered = /^\s*(?:section\s*)?0*(\d{1,2})(?!\d)/i.exec(own)?.[1]
    const section = numbered ?? [...sections].find(([, s]) => alike(words(own), words(s.name)) >= 0.6)?.[0]
    const s = section ? sections.get(section) : undefined
    if (!s || taken.has(section!)) continue
    taken.add(section!)
    files.sort(byName)
    const pairs = files.flatMap((p) => { const f = read(fileName(p)).words; return s.words.map((w, i) => ({ p, i, score: alike(f, w) })) })
      .filter((x) => x.score >= 0.6).sort((a, b) => b.score - a.score)
    const found = new Map<number, string>()
    for (const x of pairs) if (!found.has(x.i) && ![...found.values()].includes(x.p)) found.set(x.i, x.p)
    if (found.size * 2 >= Math.min(files.length, s.ids.length)) found.forEach((p, i) => { out[s.ids[i]] = p })
    else files.forEach((p, i) => { if (s.ids[i]) out[s.ids[i]] = p })
  }
}

/** lecture id → file path, for the files that can be told apart with some confidence. Each file is used once. */
export function matchFiles(lectures: MatchLecture[], paths: string[]): Record<string, string> {
  const videos = paths.filter(isVideo)
  const out: Record<string, string> = {}
  matchBySection(lectures.filter((l) => UDEMY.test(l.id)), videos, out)
  const used = new Set(Object.values(out))

  const named = lectures.filter((l) => !UDEMY.test(l.id)).map((l) => {
    const { num, name } = lectureName(l.title)
    const own = /^L(\d+)$/.exec(l.id)?.[1] ?? /^Y(\d+)$/.exec(l.id)?.[1] ?? num
    return { id: l.id, num: own ? Number(own) : undefined, words: words(name.replace(/^\d+\.\s+/, '')) }
  })
  const pairs: { id: string; path: string; score: number }[] = []
  for (const path of videos) {
    if (used.has(path)) continue
    const f = read(fileName(path))
    for (const l of named) {
      const same = f.num !== undefined && f.num === l.num
      const shared = alike(f.words, l.words)
      if (shared >= 0.6 || (same && (!f.words.size || shared >= 0.3))) pairs.push({ id: l.id, path, score: shared + (same ? 0.25 : 0) })
    }
  }
  pairs.sort((a, b) => b.score - a.score || byName(a.path, b.path))
  for (const p of pairs) {
    if (out[p.id] || used.has(p.path)) continue
    out[p.id] = p.path
    used.add(p.path)
  }
  return out
}
