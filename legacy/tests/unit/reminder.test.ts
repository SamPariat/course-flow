// The daily reminder: when it is due on this device, what it says, and the calendar file for when the app is closed.
import { reminderBody, reminderDue, reminderIcs } from '../../src/lib/reminder'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const at = (h: number, m = 0, d = 4) => new Date(2027, 0, d, h, m)
const r = { on: true, time: '18:00' }

ok(!reminderDue(r, undefined, at(17, 59)), 'not before the time')
ok(reminderDue(r, undefined, at(18, 0)), 'due at the time')
ok(reminderDue(r, '2027-01-03', at(18, 40)), 'due if not shown today')
ok(!reminderDue(r, '2027-01-04', at(18, 1)), 'once a day')
ok(!reminderDue(r, undefined, at(21)), 'opening the app hours later does not fire a stale one')
ok(!reminderDue({ on: false, time: '18:00' }, undefined, at(18)) && !reminderDue(undefined, undefined, at(18)), 'off means off')
ok(!reminderDue({ on: true, time: '' }, undefined, at(18)), 'no time, no reminder')

const task = (date: string, status: string) => ({ date, status })
const work = { x: { id: 'x', subjectId: 'os', kind: 'assignment' as const, title: 'Scheduler', date: '2027-01-06' }, y: { id: 'y', subjectId: 'os', kind: 'quiz' as const, title: 'Old quiz', date: '2027-01-01' } }
const body = reminderBody({ left: 1, minutes: 30 }, work, '2027-01-04')
ok(body === '1 lecture left today, 30 min. 1 overdue. Next due: Scheduler in 2 days.', `what is left, what is overdue and what is next (${body})`)
ok(reminderBody(undefined, undefined, '2027-01-04') === 'Time to study.', 'with nothing scheduled it just says so')

const ics = reminderIcs('18:05', at(20))
ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'), 'a calendar file with the line endings calendars expect')
ok(ics.includes('DTSTART:20270104T180500\r\n') && ics.includes('RRULE:FREQ=DAILY'), 'every day at that local time')
ok(ics.includes('BEGIN:VALARM') && ics.includes('TRIGGER:PT0M'), 'with an alarm')
ok(ics.includes('UID:') && ics.includes('DTSTAMP:'), 'and the fields importers require')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
