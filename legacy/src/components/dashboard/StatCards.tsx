import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Solid, type SolidName } from '../ui/SolidIcons'
import { useAppData } from '../../store/store'
import { totals, workItems } from '../../lib/workload'
import { studyStreak } from '../../lib/analytics'
import { addDays, fmtDay, todayKey, weekStart } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import type { CfSummary } from '../../courseplanner/useCourseSummary'
import { ProgressBar, Stat } from '../ui/Primitives'
import { ButtonLink } from '../ui/Button'
import { Skeleton } from './Panel'

export function finishDate(cf: CfSummary): string | undefined {
  return cf.tracks.map((t) => t.finish).filter(Boolean).sort().pop()
}

/**
 * The four numbers. Someone with nothing set up or studied yet gets one step to take instead of a row of zeros.
 */
export function StatCards({ cf, className = '' }: { cf: CfSummary | null | undefined; className?: string }) {
  const data = useAppData()
  const today = todayKey()
  const all = totals(workItems(data))
  const streak = studyStreak(data.activity, data.sessions)
  const studiedMin = data.sessions.reduce((n, x) => n + x.minutes, 0)
  const ws = weekStart(today)
  const between = (from: string, to: string) => data.sessions.filter((s) => s.date >= from && s.date <= to).reduce((n, s) => n + s.minutes, 0)
  const isNew = cf !== undefined && !cf?.active && !data.sessions.length && !all.doneMin
  const workload = <Stat count label="Workload completed" value={`${all.pct}%`} hint={all.estimateMin ? `${fmtH(all.doneMin)} of ${fmtH(all.estimateMin)}, ${fmtH(all.remainingMin)} left` : 'No workload yet'} />

  if (cf === undefined)
    return (
      <section aria-label="Totals" aria-busy="true" className={`grid grid-cols-2 gap-3 xl:grid-cols-4 ${className}`}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card card-pad min-h-[112px]"><Skeleton className="h-3 w-20" /><Skeleton className="mt-3 h-6 w-16" /><Skeleton className="mt-3 h-3 w-28" /></div>
        ))}
      </section>
    )

  if (isNew)
    return (
      <section aria-label="Totals" className={`card card-pad flex flex-wrap items-center justify-between gap-4 ${className}`}>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="section-title">Set up your courses</h2>
          <p className="mt-1 text-[13px] text-zinc-400">Choose what you are taking and when you start. Course Planner then tells you what to watch each day.</p>
          <ButtonLink variant="primary" to="/course-planner" className="mt-3">Set up your courses</ButtonLink>
        </div>
      </section>
    )

  const courses = cf?.tracks.reduce((n, t) => n + t.courses, 0) ?? 0
  const finish = cf ? finishDate(cf) : undefined
  return (
    <section aria-label="Totals" className={`grid grid-cols-2 gap-3 xl:grid-cols-4 ${className}`}>
      <Card icon="calendar-check" to="/course-planner">
        <Stat
          count
          label="On track"
          value={!cf?.active ? 'Not set up' : cf.missedDays ? `${cf.missedDays} missed day${cf.missedDays === 1 ? '' : 's'}` : 'On track'}
          hint={!cf?.active ? 'No courses yet' : `${courses} course${courses === 1 ? '' : 's'}${cf.missedDays ? `, ${fmtH(cf.missedHrs * 60)} to catch up` : finish ? `, finish by ${fmtDay(finish)}` : ''}`}
        />
      </Card>
      <Card icon="check-circle" tone="text-[#5f8a63]">
        {cf?.active
          ? <Stat count label="Course progress" value={`${Math.round(cf.pct)}%`} hint={`${fmtH(cf.doneHrs * 60)} of ${fmtH(cf.totalHrs * 60)} watched`} />
          : workload}
        <ProgressBar value={cf?.active ? cf.pct : all.pct} className="mt-2" label={cf?.active ? 'Course progress' : 'Workload completed'} />
      </Card>
      <Card icon="clock" to="/analytics">
        <Stat count label="Total study time" value={fmtH(studiedMin)} hint={data.sessions.length ? `${fmtH(between(ws, today))} this week, ${fmtH(between(addDays(ws, -7), addDays(ws, -1)))} last week` : 'No sessions yet'} />
      </Card>
      <Card icon="fire" big lit={streak > 0}>
        <Stat count label="Study streak" value={`${streak} day${streak === 1 ? '' : 's'}`} hint={streak ? 'Days in a row with study' : 'Study today to start one'} />
      </Card>
    </section>
  )
}

/** One number with its icon straight on the card: no ring, so the shape itself is what you see. */
function Card({ icon, tone = 'text-accent-500', big, lit, to, children }: { icon: SolidName; tone?: string; big?: boolean; lit?: boolean; to?: string; children: ReactNode }) {
  const body = (
    <>
      <span aria-hidden className={`flex shrink-0 justify-center sm:w-9 ${tone}`}><Solid name={icon} size={32} className={big ? `size-[26px] sm:size-9 ${lit ? 'flame ambient' : ''}` : 'size-[26px] sm:size-8'} /></span>
      <div className="min-w-0 flex-1">{children}</div>
      {to && <ArrowRight size={15} aria-hidden className="hidden shrink-0 text-zinc-500 2xl:block" />}
    </>
  )
  const cls = 'card flex min-w-0 items-center gap-2.5 px-3 py-3.5 sm:gap-3.5 sm:px-4'
  return to ? <Link to={to} className={`${cls} hover:border-zinc-600`}>{body}</Link> : <div className={cls}>{body}</div>
}
