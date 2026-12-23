import { addDays, weekStart } from './dates'

export type StudyRange = '1W' | '1M' | '3M' | '1Y'

export interface StudyPoint {
  /** First and last day the bar covers. */
  from: string
  to: string
  minutes: number
}

export interface StudySeries {
  by: 'day' | 'week'
  points: StudyPoint[]
  totalMin: number
}

const SPAN: Record<StudyRange, { by: 'day' | 'week'; count: number }> = {
  '1W': { by: 'day', count: 7 },
  '1M': { by: 'day', count: 30 },
  '3M': { by: 'week', count: 13 },
  '1Y': { by: 'week', count: 52 },
}

/** Time from saved study sessions, one bar per day or per week, ending today. Nothing is estimated or smoothed. */
export function studySeries(sessions: readonly { date: string; minutes: number }[], range: StudyRange, today: string): StudySeries {
  const { by, count } = SPAN[range]
  const thisWeek = weekStart(today)
  const points = Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i
    const from = by === 'day' ? addDays(today, -back) : addDays(thisWeek, -7 * back)
    const end = by === 'day' ? from : addDays(from, 6)
    return { from, to: end > today ? today : end, minutes: 0 }
  })
  for (const s of sessions) {
    const p = points.find((x) => s.date >= x.from && s.date <= x.to)
    if (p) p.minutes += s.minutes
  }
  return { by, points, totalMin: points.reduce((n, p) => n + p.minutes, 0) }
}
