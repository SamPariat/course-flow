import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { fmtDay, fmtWeekday, todayKey } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import type { CfSummary } from '../../courseplanner/useCourseSummary'
import { Panel, PanelLink, Skeleton } from './Panel'

/** "DAA — Abdul Bari …" and "Computer Networks (Neso …)" read as "DAA" and "Computer Networks" in a narrow column. */
const shortName = (title: string) => title.split(/\s+[—(]/)[0]

const SHOWN = 3

function daySummary(items: CfSummary['todayItems'], past: boolean, planBy: CfSummary['planBy']): string {
  const what = planBy === 'sections' ? 'section' : 'course'
  const left = items.filter((x) => !x.done)
  const total = `${items.length} ${what}${items.length === 1 ? '' : 's'}, ${fmtH(items.reduce((n, x) => n + x.hrs, 0) * 60)}`
  return !left.length ? `${total}, all done` : past ? `${total}, ${left.length} not ticked` : total
}

/** Monday to Sunday: what the planner has on each day. Columns on wide screens, one day under another on narrow ones. */
export function WeekGrid({ cf, className = '' }: { cf: CfSummary | null | undefined; className?: string }) {
  const today = todayKey()
  const days = Object.keys(cf?.week ?? {}).sort()
  return (
    <Panel icon="calendar-dots" fold id="week-h" title="This week" className={className} action={<PanelLink to="/course-planner">Open planner</PanelLink>}>
      {cf === undefined ? (
        <div aria-busy="true" className="grid gap-2 lg:grid-cols-7">{[0, 1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-8 lg:h-28" />)}</div>
      ) : !cf?.active || !days.length ? (
        <p className="text-[13px] text-zinc-500">Your week appears here once your courses are set up.</p>
      ) : (
        <ol className="grid divide-y divide-zinc-800 lg:grid-cols-7 lg:divide-x lg:divide-y-0">
          {days.map((date) => {
            const items = cf.week[date]
            const isToday = date === today
            return (
              <li key={date} className="min-w-0 py-2 first:pt-0 last:pb-0 lg:px-1.5 lg:py-0 lg:first:pl-0 lg:last:pr-0">
                <h3 aria-current={isToday ? 'date' : undefined} className={`flex items-baseline gap-2 rounded-md px-1.5 py-1 text-[12.5px] lg:flex-col lg:items-center lg:gap-0 ${isToday ? 'bg-accent-600 text-zinc-100' : 'text-zinc-300'}`}>
                  <span className="font-semibold">{fmtWeekday(date).slice(0, 3)}</span>
                  <span className={`text-[12px] ${isToday ? 'text-zinc-100' : 'text-zinc-500'}`}>{fmtDay(date)}</span>
                </h3>
                {!items.length ? <p className="px-1.5 pt-1 text-[12px] text-zinc-500 lg:text-center">{date < today && cf.planBy === 'sections' ? '' : 'Nothing planned'}</p> : (
                  <>
                  {/* Under 1024px only today is listed in full; the other days are one line each. */}
                  {!isToday && <Link to="/course-planner" className="flex min-h-9 items-center px-1.5 text-[12.5px] text-zinc-400 hover:text-zinc-100 max-md:min-h-11 lg:hidden">{daySummary(items, date < today, cf.planBy)}</Link>}
                  <ul className={`mt-1.5 space-y-1 ${isToday ? '' : 'max-lg:hidden'}`}>
                    {items.slice(0, SHOWN).map((x, i) => {
                      const missed = !x.done && date < today
                      const Icon = x.done ? Check : undefined
                      return (
                        <li key={i}>
                          <Link to="/course-planner" title={`${x.title}, ${x.detail}`} className="flex min-h-9 items-center gap-1.5 rounded-md bg-raised px-1.5 py-1 hover:bg-zinc-800 max-md:min-h-11">
                            {Icon && <Icon size={13} aria-hidden className={`shrink-0 ${x.done ? 'text-ok' : 'text-warn'}`} />}
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate text-[12px] ${x.done ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>{shortName(x.title)}</span>
                              <span className="num block text-[12px] text-zinc-500">{fmtH(x.hrs * 60)}</span>
                            </span>
                            <span className="sr-only">{x.done ? 'done' : missed ? 'not ticked' : 'planned'}</span>
                          </Link>
                        </li>
                      )
                    })}
                    {items.length > SHOWN && <li><Link to="/course-planner" className="block px-1.5 py-1 text-[12px] text-zinc-400 hover:underline max-md:flex max-md:min-h-11 max-md:items-center">+{items.length - SHOWN} more</Link></li>}
                  </ul>
                  </>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
