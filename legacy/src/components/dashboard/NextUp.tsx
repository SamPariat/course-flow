import { Link } from 'react-router-dom'
import { Play } from 'lucide-react'
import { Thumb } from '../ui/Thumb'
import { Button, ButtonLink } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { fmtDay } from '../../lib/dates'
import { firstLeft, playToday } from '../../lib/today'
import { lectureName } from '../../lib/classroom'
import { fmtH } from '../../lib/duration'
import { courseName, lectureSpan, lectureTitle } from '../../lib/planWords'
import type { CfSummary } from '../../courseplanner/useCourseSummary'

/** The one thing to do now: the next lecture of today's plan, with its play button. Nothing when there is none left. */
export function NextUp({ cf, className = '' }: { cf: CfSummary | null | undefined; className?: string }) {
  const block = cf?.todayItems.find((x) => !x.done && firstLeft(x.lectures ?? []))
  const now = block && firstLeft(block.lectures!)
  if (!block || !now) return null
  const span = lectureSpan(block.detail)
  return (
    <section aria-labelledby="next-h" className={`card next-up flex flex-wrap items-end gap-x-7 gap-y-5 p-5 sm:p-7 ${className}`}>
      {now.yt && <Thumb yt={now.yt} className="aspect-video w-full rounded-lg sm:w-60" />}
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-[14px] text-zinc-400">Next, in {courseName(block.title)}</p>
        <h2 id="next-h" className="mt-1 font-[family-name:var(--font-display)] text-[30px] leading-[1.1] text-zinc-50 text-balance sm:text-[42px]">{lectureTitle(lectureName(now.title).name)}</h2>
        <p className="mt-3 text-[14px] text-zinc-300">{span ? `Today is ${span}, ${fmtH(block.hrs * 60)} in all.` : `${fmtH(block.hrs * 60)} today.`}</p>
      </div>
      <ButtonLink variant="primary" icon={<Play size={16} fill="currentColor" />} to={playToday(now)}>Play lecture</ButtonLink>
    </section>
  )
}

/** Said before anything else: a course is planned to end after its exam, with the fix where there is one. */
export function ExamRisk({ cf }: { cf: CfSummary }) {
  const toast = useToast()
  const fix = async () => {
    const { saveExamOrder } = await import('../../courseplanner/CourseFlow')
    toast('Studying the earliest exam first', 'success', { label: 'Undo', run: saveExamOrder() })
  }
  return (
    <section role="alert" aria-label="Exam at risk" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-warn/60 bg-warn/10 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 basis-72 text-[14px] text-zinc-100">
        {cf.examRisk.map((r) => (
          <p key={r.courseId}>{r.passed ? `The ${courseName(r.name)} exam has passed with lectures left.` : `${courseName(r.name)} finishes ${r.lateDays} day${r.lateDays === 1 ? '' : 's'} after its exam on ${fmtDay(r.date)}.`}</p>
        ))}
        <p className="text-[13px] text-zinc-300">{cf.examFix === 'all' ? 'Studying the earliest exam first meets every exam, at the same hours a day.' : cf.examFix === 'some' ? 'Studying the earliest exam first meets more of them. You will still need more hours a day.' : 'It needs more hours a day than you have planned.'}</p>
      </div>
      {cf.examFix ? <Button onClick={() => void fix()}>Study earliest exam first</Button> : <ButtonLink to="/course-planner">Change the plan</ButtonLink>}
    </section>
  )
}

/** Where the plan stands, as one line of figures. */
export function PlanLine({ cf, weekMin, lastMin, streak, className = '' }: { cf: CfSummary; weekMin: number; lastMin: number; streak: number; className?: string }) {
  return (
    <ul aria-label="Where you stand" className={`flex flex-wrap gap-x-8 gap-y-2 px-1 text-[14px] text-zinc-400 [&_b]:font-semibold [&_b]:text-zinc-100 ${className}`}>
      <li><b className="num">{fmtH(cf.doneHrs * 60)}</b> of {fmtH(cf.totalHrs * 60)} watched</li>
      <li><b className="num">{fmtH(weekMin)}</b> studied this week, {fmtH(lastMin)} last week</li>
      {streak > 0 && <li><b className="num">{streak}</b> day{streak === 1 ? '' : 's'} in a row</li>}
      {cf.missedDays > 0 && <li><Link to="/course-planner" className="text-warn hover:underline"><span className="num">{fmtH(cf.missedHrs * 60)}</span> to catch up from {cf.missedDays === 1 ? 'one missed day' : `${cf.missedDays} missed days`}</Link></li>}
    </ul>
  )
}
