/** Which YouTube video is which lecture: by its title and its length together, never by its place alone. Used by `npm run videos`. */
import type { Blocked } from './playerErrors'

export interface Lecture { title: string; /** Seconds. */ sec: number }
export interface Video { id: string; title: string; /** Seconds; undefined when the source does not say. */ sec?: number; blocked?: Blocked }
export interface Matched { /** By lecture, from 0; '' where none fits. */ ids: string[]; /** Lectures without a video, with the closest one. */ missing: { at: number; title: string; closest?: string }[] }

const NOISE = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'in', 'on', 'for', 'with', 'by'])
const words = (s: string) => new Set(s.normalize('NFKC').toLowerCase().replace(/&amp;/g, '&').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !NOISE.has(w)))
function alike(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return a.size === b.size ? 1 : 0
  let both = 0
  for (const w of a) if (b.has(w)) both++
  return (2 * both) / (a.size + b.size)
}

/** `slack`: how many seconds a length may be off (more where the lecture list only has whole minutes). */
export function matchVideos(lectures: Lecture[], videos: Video[], slack = 3): Matched {
  const lw = lectures.map((l) => words(l.title)), vw = videos.map((v) => words(v.title))
  const pairs: { l: number; v: number; score: number }[] = []
  lectures.forEach((lec, l) => videos.forEach((vid, v) => {
    const same = alike(lw[l], vw[v])
    const off = vid.sec === undefined ? undefined : Math.abs(vid.sec - lec.sec)
    const fits = off === undefined ? same >= 0.85 : off <= slack ? same >= 0.5 : same >= 0.75 && off <= 30 // YouTube's copy often has a few seconds more at the end
    if (!fits) return
    // Lectures that share a title (parts of one topic) are told apart by length, then by their order.
    pairs.push({ l, v, score: same * 10 - (off === undefined ? 0 : Math.min(1, off / (slack * 4 + 1))) - (Math.abs(l - v) / Math.max(lectures.length, videos.length)) * 0.5 })
  }))
  pairs.sort((a, b) => b.score - a.score || a.l - b.l)
  const ids = lectures.map(() => '')
  const used = new Set<number>()
  for (const { l, v } of pairs) if (!ids[l] && !used.has(v)) { ids[l] = videos[v].id; used.add(v) }
  const missing = lectures.flatMap((lec, at) => {
    if (ids[at]) return []
    const best = videos.map((x, v) => ({ x, score: used.has(v) ? -1 : alike(lw[at], vw[v]) })).sort((a, b) => b.score - a.score)[0]
    return [{ at, title: lec.title, closest: best && best.score > 0.3 ? best.x.title : undefined }]
  })
  return { ids, missing }
}

/** "PT1H2M3S" → seconds. */
export function isoSeconds(s: string): number | undefined {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s)
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : undefined
}

/** Rows of a CSV or tab-separated file, with quotes. */
export function rowsOf(text: string): string[][] {
  const tab = (text.split('\n')[0] ?? '').includes('\t') ? '\t' : ','
  const rows: string[][] = [[]]
  let cell = '', quoted = false
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += c; i++ } else quoted = false }
    else if (c === '"' && !cell) quoted = true
    else if (c === tab || c === '\n') { rows[rows.length - 1].push(cell); cell = ''; if (c === '\n') rows.push([]) }
    else cell += c
  }
  rows[rows.length - 1].push(cell)
  return rows.filter((r) => r.some((x) => x.trim()))
}

/** The videos in a sheet: any row with a YouTube video link, its longest other text as the title, and its length if there is one. */
export function videosInSheet(text: string): Video[] {
  const out = new Map<string, Video>()
  for (const row of rowsOf(text)) {
    const id = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})(?![\w-])/.exec(row.join(' '))?.[1]
    if (!id || out.has(id)) continue
    const cells = row.map((x) => x.trim()).filter((x) => x && !/https?:|youtu\.?be/.test(x))
    const time = cells.find((x) => /^\d{1,3}:\d{2}(:\d{2})?$/.test(x))
    const title = cells.filter((x) => /\p{L}{2}/u.test(x)).sort((a, b) => b.length - a.length)[0]
    if (title) out.set(id, { id, title, sec: time?.split(':').reduce((n, x) => n * 60 + Number(x), 0) })
  }
  return [...out.values()]
}
