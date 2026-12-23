import { fmtMinutes } from './dates'

/** Reads "12:34" (min:sec), "1:02:11", "45 min", "1.5 h", "1 h 20 min", "2 hours" or a bare number of minutes. Returns minutes. */
export function parseDuration(s: string): number | undefined {
  const t = s.trim().toLowerCase()
  let m = /(\d{1,2}):(\d{2}):(\d{2})/.exec(t)
  if (m) return Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60
  m = /(\d{1,3}):(\d{2})(?!\d)/.exec(t)
  if (m) return Number(m[1]) + Number(m[2]) / 60
  m = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b\s*(?:(\d+)\s*(?:m|min|mins|minutes)\b)?/.exec(t)
  if (m) return Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0)
  m = /(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/.exec(t)
  if (m) return Number(m[1])
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t)
  return undefined
}

const DURATION_IN_LINE =
  /(\(?\s*(?:\d{1,2}:\d{2}:\d{2}|\d{1,3}:\d{2}(?!\d)|\d+(?:\.\d+)?\s*(?:h|hr|hrs|hours?)\b(?:\s*\d+\s*(?:m|min|mins|minutes)\b)?|\d+(?:\.\d+)?\s*(?:m|min|mins|minutes)\b)\s*\)?)\s*$/i

/** One item per line; a length at the end of a line is read and removed from the title. Lengths in seconds. */
export function parseTitledDurations(text: string): { title: string; sec?: number }[] {
  const out: { title: string; sec?: number }[] = []
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) continue
    let sec: number | undefined
    const m = DURATION_IN_LINE.exec(line)
    if (m) {
      const min = parseDuration(m[1].replace(/[()]/g, ''))
      if (min && min > 0) sec = Math.round(min * 60)
      line = line.slice(0, m.index)
    }
    line = line
      .replace(/^\s*(?:[-*•▪◦]|\d{1,3}[.)]|#\d{1,3})\s+/, '')
      .replace(/[\s|·:–—-]+$/, '')
      .trim()
    if (line) out.push({ title: line, sec })
  }
  return out
}

/** "2 h 30 min" style, rounded to the minute. */
export function fmtHours(min: number | undefined): string {
  if (!min || min < 0.5) return '0 min'
  return fmtMinutes(Math.round(min))
}

/** Hours and minutes, the one way the site writes them: 45 min, 1 h 22 min; from ten hours on, whole hours. */
export function fmtH(min: number | undefined): string {
  const m = Math.round(min ?? 0)
  if (m === 0) return '0 h'
  if (m < 60) return `${m} min`
  return m >= 600 ? `${Math.round(m / 60)} h` : fmtMinutes(m)
}

/** Seconds as m:ss or h:mm:ss. */
export function fmtClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** "h:mm" input helpers for availability fields. */
export function minToHM(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return `${h}:${String(m).padStart(2, '0')}`
}

export function hmToMin(v: string): number | undefined {
  const t = v.trim()
  if (!t) return 0
  const m = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(t)
  if (m) return Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0)
  const d = parseDuration(t)
  return d === undefined ? undefined : Math.round(d)
}
