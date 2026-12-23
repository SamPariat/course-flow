import { useState } from 'react'
import { useAppData } from '../../store/store'
import { studySeries, type StudyRange, type StudyPoint } from '../../lib/studySeries'
import { fmtDay, fmtWeekday, todayKey } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { Segmented } from '../ui/Primitives'
import { Panel } from './Panel'

const RANGES: { value: StudyRange; label: string }[] = [{ value: '1W', label: '1W' }, { value: '1M', label: '1M' }, { value: '3M', label: '3M' }, { value: '1Y', label: '1Y' }]
const NAMES: Record<StudyRange, string> = { '1W': 'the last 7 days', '1M': 'the last 30 days', '3M': 'the last 13 weeks', '1Y': 'the last 52 weeks' }

/** Time from your study sessions, as bars: by day for a week or a month, by week for longer. */
export function StudyChart({ className = '' }: { className?: string }) {
  const { sessions } = useAppData()
  const [range, setRange] = useState<StudyRange>('1W')
  const { by, points, totalMin } = studySeries(sessions, range, todayKey())
  // The top of the scale is a whole number of hours, at least one.
  const top = Math.max(1, Math.ceil(Math.max(...points.map((p) => p.minutes)) / 60)) * 60
  const name = (p: StudyPoint) => (by === 'day' ? `${fmtWeekday(p.from)}, ${fmtDay(p.from)}` : `week of ${fmtDay(p.from)}`)
  return (
    <Panel icon="chart-bar" fold id="time-h" title="Study time" className={className} action={<Segmented label="Range" value={range} options={RANGES} onChange={setRange} />}>
      <p className="text-[12.5px] text-zinc-400"><span className="num font-semibold text-zinc-100">{fmtH(totalMin)}</span> in {NAMES[range]}</p>
      <div aria-hidden className="mt-3 flex min-h-[140px] flex-1 gap-2">
        <div className="num flex flex-col justify-between pb-5 text-right text-[12px] text-zinc-500"><span>{fmtH(top)}</span><span>0</span></div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className={`flex flex-1 items-end border-t border-b border-t-[var(--chart-grid)] border-b-[var(--chart-axis)] ${points.length > 20 ? 'gap-px' : 'gap-2'}`}>
            {points.map((p) => (
              <span key={p.from} title={`${name(p)}: ${fmtH(p.minutes)}`} className="flex h-full min-w-0 flex-1 items-end justify-center">
                <span className="w-full max-w-7 rounded-t-[4px] bg-[var(--chart-series)]" style={{ height: p.minutes ? `max(3px, ${(p.minutes / top) * 100}%)` : 0 }} />
              </span>
            ))}
          </div>
          <div className="flex h-5 items-end justify-between text-[12px] text-zinc-500">
            {range === '1W'
              ? points.map((p) => <span key={p.from} className="flex-1 text-center">{fmtWeekday(p.from).slice(0, 3)}</span>)
              : <><span>{fmtDay(points[0].from)}</span><span>Today</span></>}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>Study time in {NAMES[range]}</caption>
        <thead><tr><th scope="col">{by === 'day' ? 'Day' : 'Week'}</th><th scope="col">Time studied</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.from}><th scope="row">{name(p)}</th><td>{fmtH(p.minutes)}</td></tr>)}</tbody>
      </table>
    </Panel>
  )
}
