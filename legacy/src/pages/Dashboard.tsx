import { Link } from 'react-router-dom'
import { useLayout } from '../components/layout/LayoutContext'
import { useAppData } from '../store/store'
import { totals, workItems } from '../lib/workload'
import { addDays, fmtDay, fmtWeekday, weekStart } from '../lib/dates'
import { fmtH } from '../lib/duration'
import { useToday } from '../lib/useToday'
import { useTimer } from '../store/timer'
import { ButtonLink } from '../components/ui/Button'
import { firstLeft, todayQueue } from '../lib/today'
import { useCourseSummary, type CfSummary } from '../courseplanner/useCourseSummary'
import { BackupCard } from '../components/data/Backup'
import { RestoreCard } from '../components/data/RestoreContent'
import { GroupPanel } from '../components/group/GroupPanel'
import { ReviewPanel } from '../components/review/ReviewPanel'
import { finishDate, StatCards } from '../components/dashboard/StatCards'
import { studyStreak } from '../lib/analytics'
import { ExamRisk, NextUp, PlanLine } from '../components/dashboard/NextUp'
import { TodayPanel } from '../components/dashboard/TodayPanel'
import { ComingUp } from '../components/dashboard/ComingUp'
import { ContinueLearning } from '../components/dashboard/ContinueLearning'
import { WeekGrid } from '../components/dashboard/WeekGrid'
import { StudyChart } from '../components/dashboard/StudyChart'
import { CoursesPanel } from '../components/dashboard/CoursesPanel'
import { CalendarPanel } from '../components/dashboard/CalendarPanel'

/**
 * The dashboard: greeting, four numbers, today's work beside what is coming up, where you left off, the week, then time
 * studied, courses, reviews and the calendar. On phones the order is greeting, today, numbers, coming up, week, the rest.
 */
export function Dashboard() {
  const data = useAppData()
  const { timer } = useTimer()
  const cf = useCourseSummary()
  const today = useToday()
  const { openQuick } = useLayout()
  const next = firstLeft(todayQueue(cf))
  const ws = weekStart(today)
  const between = (from: string, to: string) => data.sessions.filter((x) => x.date >= from && x.date <= to).reduce((n, x) => n + x.minutes, 0)
  const finish = cf?.active ? finishDate(cf) : undefined

  const blank = cf !== undefined && !cf?.active && !data.sessions.length && !Object.keys(data.classroom).length
    && !data.attempts.length && !Object.keys(data.progress).length && !Object.keys(data.prefs.assessments ?? {}).length

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h1 className="page-title">{greeting()}{data.prefs.displayName ? `, ${data.prefs.displayName}` : ''}</h1>
          <p className="mt-1 text-[14px] text-zinc-400">{fmtWeekday(today)}, {fmtDay(today)}{finish ? `. Everything finished by ${fmtDay(finish)}` : ''}</p>
        </div>
        {!blank && (
          <p className="flex gap-x-5 text-[13px]">
            <button type="button" onClick={() => openQuick('log')} className={quiet}>Log study time</button>
            <Link to="/classroom?view=library&new=1" className={quiet}>Add resource</Link>
          </p>
        )}
      </header>
      {cf && cf.examRisk.length > 0 && <ExamRisk cf={cf} />}
      {next ? <NextUp cf={cf} /> : !blank && (
        <div>
          <p className="max-w-2xl text-[15px] leading-relaxed text-zinc-300">{summary(cf)}</p>
          {!timer && cf?.active && <ButtonLink variant="primary" to="/course-planner" className="mt-3">Open Course Planner</ButtonLink>}
        </div>
      )}
      {cf?.active && <PlanLine cf={cf} weekMin={between(ws, today)} lastMin={between(addDays(ws, -7), addDays(ws, -1))} streak={studyStreak(data.activity, data.sessions)} />}
      <RestoreCard />
      <BackupCard />
      <GroupPanel />

      {/* Until there is a plan or some study, one step is all there is to show. */}
      {blank ? <StatCards cf={cf} /> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {!cf?.active && <StatCards cf={cf} className="lg:col-span-12" />}
          <TodayPanel cf={cf} offerSetup={data.sessions.length > 0 || totals(workItems(data)).doneMin > 0} className="lg:col-span-7" />
          <ComingUp cf={cf} className="lg:col-span-5" />
          <WeekGrid cf={cf} className="max-sm:order-1 lg:col-span-12" />
          <ContinueLearning className="lg:col-span-7" />
          <CoursesPanel className="max-sm:order-1 lg:col-span-5" />
          <div className="empty:hidden lg:col-span-12"><ReviewPanel /></div>
          <StudyChart className="max-sm:order-1 lg:col-span-7" />
          <CalendarPanel today={today} cf={cf} className="max-sm:order-1 lg:col-span-5" />
        </div>
      )}
    </div>
  )
}

const quiet = 'flex min-h-9 items-center text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-zinc-100 hover:decoration-zinc-400 max-md:min-h-11'

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function summary(cf: CfSummary | null | undefined): string {
  if (cf === undefined) return ''
  if (!cf || !cf.active) return 'Set up your courses in Course Planner and each day shows what to watch.'
  const left = cf.todayItems.filter((x) => !x.done)
  const hrs = left.reduce((n, x) => n + x.hrs, 0)
  if (cf.planBy === 'sections') {
    return !cf.todayItems.length ? 'Nothing is planned today.' : !left.length ? "Today's sections are done." : `${left.length === 1 ? 'One section is' : `${left.length} sections are`} left for today.`
  }
  const todayLine = !cf.todayItems.length ? 'Nothing is scheduled today.' : !left.length ? `Today's lectures are done, ${cf.todayItems.length} in all.` : `${left.length === 1 ? 'One course is' : `${left.length} courses are`} left today, about ${fmtH(hrs * 60)}.`
  return cf.missedDays ? `${todayLine} ${cf.missedDays} earlier day${cf.missedDays === 1 ? '' : 's'} not ticked off yet.` : todayLine
}
