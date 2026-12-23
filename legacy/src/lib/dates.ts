/** Local-date helpers. Dates for tasks are stored as local YYYY-MM-DD strings. */

const pad = (n: number) => String(n).padStart(2, '0')

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The hour the study day ends: work after midnight still belongs to the evening. Set in Settings; 0 is midnight. */
let dayEnd = 4
export function setDayEnd(hour: number | undefined): void {
  dayEnd = hour === undefined || !(hour >= 0 && hour <= 6) ? 4 : hour
}
/** The day a moment counts for. */
export const studyDate = (at: Date = new Date()): Date => new Date(at.getTime() - dayEnd * 3600_000)
/** Milliseconds until the next study day begins. */
export function untilNewDay(now = new Date()): number {
  const d = studyDate(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - d.getTime()
}

export function todayKey(): string {
  return toDateKey(studyDate())
}

export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDays(key: string, n: number): string {
  const d = fromDateKey(key)
  d.setDate(d.getDate() + n)
  return toDateKey(d)
}

export function diffDays(a: string, b: string): number {
  return Math.round((fromDateKey(a).getTime() - fromDateKey(b).getTime()) / 86400000)
}

/** Monday of the week containing the date. */
export function weekStart(key: string): string {
  const d = fromDateKey(key)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return toDateKey(d)
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function dateKeyOfIso(iso: string): string {
  return toDateKey(studyDate(new Date(iso)))
}

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const DAY_Y = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

export function fmtDay(key: string): string {
  const d = fromDateKey(key)
  return d.getFullYear() === new Date().getFullYear() ? DAY.format(d) : DAY_Y.format(d)
}

export function fmtWeekday(key: string): string {
  return WEEKDAY.format(fromDateKey(key))
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso)
  return `${fmtDay(toDateKey(d))}, ${TIME.format(d)}`
}

export function relativeDay(key: string): string {
  const n = diffDays(key, todayKey())
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  if (n < 0) return `${-n} days ago`
  if (n < 7) return `${fmtWeekday(key)}, ${fmtDay(key)}`
  return fmtDay(key)
}

export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  const d = Math.floor(s / 86400)
  if (d < 7) return d === 1 ? 'yesterday' : `${d} days ago`
  return fmtDay(dateKeyOfIso(iso))
}

export function fmtMinutes(min?: number): string {
  if (!min) return ''
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
}
