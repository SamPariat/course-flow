/** A daily study reminder: a browser notification while the app is open, and a calendar file for when it is not. */
import type { Assessment, ID } from '../types/models'
import { comingUp } from './assessments'
import { diffDays, toDateKey } from './dates'
import { fmtH } from './duration'

export interface Reminder { on: boolean; time: string }

/** How late the app may still remind you, when it was closed or asleep at the time. */
const LATE_MIN = 60

const parse = (time: string) => /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)

export function reminderDue(r: Reminder | undefined, lastShown: string | undefined, now: Date): boolean {
  const t = r?.on ? parse(r.time) : null
  if (!t || lastShown === toDateKey(now)) return false
  const late = now.getHours() * 60 + now.getMinutes() - (Number(t[1]) * 60 + Number(t[2]))
  return late >= 0 && late < LATE_MIN
}

export interface PlanLeft { left: number; minutes: number; next?: string }

export function reminderBody(plan: PlanLeft | undefined, assessments: Record<ID, Assessment> | undefined, today: string): string {
  const parts: string[] = []
  if (plan?.left) {
    parts.push(`${plan.left} lecture${plan.left === 1 ? '' : 's'} left today, ${fmtH(plan.minutes)}.`)
    if (plan.next) parts.push(`Next: ${plan.next.replace(/[.\s]+$/, '')}.`)
  }
  const work = comingUp(assessments, today)
  const late = work.filter((a) => a.overdue).length
  if (late) parts.push(`${late} overdue.`)
  const next = work.find((a) => !a.overdue)
  if (next) {
    const n = diffDays(next.date, today)
    parts.push(`Next due: ${next.title} ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}.`)
  }
  return parts.join(' ') || 'Time to study.'
}

/** A daily calendar event with an alarm, in the device's local time. */
export function reminderIcs(time: string, now: Date): string {
  const [, h, m] = parse(time) ?? ['', '18', '00']
  const day = toDateKey(now).replace(/-/g, '')
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CourseFlow//Study reminder//EN',
    'BEGIN:VEVENT',
    'UID:courseflow-daily-study-reminder',
    `DTSTAMP:${stamp}`,
    `DTSTART:${day}T${h}${m}00`,
    'DURATION:PT15M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Study (CourseFlow)',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Time to study',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
