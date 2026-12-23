// The dashboard's study-time chart: saved sessions added up by day (a week or a month) or by week (three months, a year).
import { studySeries } from '../../src/lib/studySeries'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const s = (date: string, minutes: number) => ({ date, minutes })
const sessions = [s('2026-12-22', 30), s('2026-12-22', 15), s('2026-12-16', 60), s('2026-12-15', 20), s('2026-11-23', 40), s('2026-11-22', 500), s('2026-12-23', 99), s('2025-12-20', 70)]
const today = '2026-12-22' // a Tuesday

const w = studySeries(sessions, '1W', today)
ok(w.points.length === 7 && w.points[0].from === '2026-12-16' && w.points[6].from === today, 'a week is the last seven days, ending today')
ok(w.points[6].minutes === 45 && w.points[0].minutes === 60 && w.totalMin === 105, `sessions of a day add up; nothing after today counts (${w.totalMin})`)
ok(w.by === 'day', 'a week is drawn by day')

const m = studySeries(sessions, '1M', today)
ok(m.points.length === 30 && m.points[0].from === '2026-11-23' && m.totalMin === 165, `a month is the last thirty days (${m.points[0].from}, ${m.totalMin})`)

const q = studySeries(sessions, '3M', today)
ok(q.by === 'week' && q.points.length === 13, 'three months is thirteen weeks')
ok(q.points[12].from === '2026-12-21' && q.points[12].to === '2026-12-22' && q.points[12].minutes === 45, 'the current week starts on Monday and stops today')
ok(q.points[11].from === '2026-12-14' && q.points[11].minutes === 80, `the week before is Monday to Sunday (${q.points[11].minutes})`)

const y = studySeries(sessions, '1Y', today)
ok(y.by === 'week' && y.points.length === 52 && y.totalMin === 45 + 80 + 540, `a year is 52 weeks and leaves out what is older (${y.totalMin})`)

ok(studySeries([], '1W', today).totalMin === 0 && studySeries([], '1W', today).points.length === 7, 'no sessions gives empty bars, not an error')
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
