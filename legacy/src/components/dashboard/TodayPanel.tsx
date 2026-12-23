import { Link } from 'react-router-dom'
import { Bell, Check, Pause, Play, Square } from 'lucide-react'
import { pauseTimer, resumeTimer, roundOf, useTimer } from '../../store/timer'
import { TIME_UP_EVENT } from '../timer/TimeUpDialog'
import { fmtClock, fmtH } from '../../lib/duration'
import { lectureName } from '../../lib/classroom'
import { courseName, lectureSpan, lectureTitle } from '../../lib/planWords'
import { firstLeft, playToday } from '../../lib/today'
import type { CfSummary, CfTodayItem } from '../../courseplanner/useCourseSummary'
import { FINISH_SESSION_EVENT } from '../timer/FinishSessionDialog'
import { TimerRing } from '../timer/TimerRing'
import { useMorph } from '../../lib/morph'
import { EmptyState } from '../ui/Primitives'
import { Button, ButtonLink } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { Panel, PanelLink, Skeleton } from './Panel'

/** Today's lectures or sections, as the planner has them. A row plays its first lecture not yet watched, in the Classroom. */
export function TodayPanel({ cf, offerSetup, className = '' }: { cf: CfSummary | null | undefined; offerSetup: boolean; className?: string }) {
  const items = cf?.todayItems ?? []
  const grow = useMorph()
  const tracks = [...new Set(items.map((x) => x.track))]
  return (
    <Panel icon="play" id="today-h" title={cf?.planBy === 'sections' ? "Today's sections" : "Today's lectures"} className={className} action={<PanelLink to="/course-planner">Open Course Planner</PanelLink>}>
      <CurrentSession />
      {cf === undefined ? (
        <div aria-busy="true" className="space-y-2"><span className="sr-only">Loading your plan…</span><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
      ) : !items.length ? (
        <EmptyState compact title={cf?.active ? 'Nothing scheduled today' : 'No courses set up'} action={!cf?.active && offerSetup ? <ButtonLink size="sm" variant="primary" to="/course-planner">Set up your courses</ButtonLink> : undefined}>
          {cf?.active ? 'Today is a rest day in your plan, or every course is already finished.' : 'Pick the courses you are taking and Course Planner schedules them day by day.'}
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border border-zinc-800">
          {tracks.map((t) => (
            <div key={t} className="border-b border-zinc-800 last:border-b-0">
              {tracks.length > 1 && <div className="px-3 pt-2 pb-1 text-[12px] font-medium text-zinc-300">{t}</div>}
              <ul className="divide-y divide-zinc-800">
                {items.filter((x) => x.track === t).map((x, i) => {
                  const now = firstLeft(x.lectures ?? []) ?? x.lectures?.[0]
                  return (
                  <li key={x.courseId ?? i} className="group/row flex items-center hover:bg-raised">
                    <Link to={now ? playToday(now) : '/course-planner'} data-morph onClick={(e) => { if (now) grow(e, playToday(now), `lecture:${now.resId}:${now.videoId}`) }} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2.5 pl-3">
                      {now && !x.done && <Play size={14} aria-hidden fill="currentColor" className="shrink-0 text-zinc-300" />}
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[14.5px] sm:truncate ${x.done ? 'text-zinc-500' : 'text-zinc-100'}`}>{now ? lectureTitle(lectureName(now.title).name) : courseName(x.title)}</span>
                        <span className="block text-[12.5px] text-zinc-400 sm:truncate">{now && `${courseName(x.title)}, `}<span className="whitespace-nowrap">{lectureSpan(x.detail) ?? x.detail}</span><span className="sm:hidden">, {fmtH(x.hrs * 60)}</span></span>
                      </span>
                      {x.done && <span className="sr-only">done</span>}
                      <span className="num shrink-0 text-[12.5px] text-zinc-400 max-sm:hidden">{fmtH(x.hrs * 60)}</span>
                    </Link>
                    {x.courseId && x.spans && <DoneButton item={x} />}
                  </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}

/** Marks a block of today watched. */
function DoneButton({ item }: { item: CfTodayItem }) {
  const toast = useToast()
  const change = async () => {
    const { saveTicks } = await import('../../courseplanner/CourseFlow')
    const undo = saveTicks(item.courseId, item.spans, !item.done)
    toast(item.done ? `${courseName(item.title)} is back on today’s list` : `${courseName(item.title)} done for today`, item.done ? 'info' : 'success', { label: 'Undo', run: undo })
  }
  return (
    <button type="button" onClick={() => void change()} aria-label={`${courseName(item.title)}: ${item.done ? 'mark not done' : 'mark done'}`}
      className={`mx-1.5 flex h-9 w-[92px] shrink-0 items-center justify-center gap-1.5 rounded-md text-[12.5px] whitespace-nowrap transition-colors hover:bg-white/[0.07] hover:text-zinc-50 focus-visible:opacity-100 max-sm:h-11 max-sm:w-[84px] ${item.done ? 'font-medium text-ok' : 'text-zinc-400'}`}>
      {item.done ? <><Check size={15} strokeWidth={2.5} aria-hidden /> Done</> : 'Mark done'}
    </button>
  )
}

/** The running timer, with its bigger controls; nothing while no timer is going. */
function CurrentSession() {
  const { timer, ms, running } = useTimer()
  if (!timer) return null
  const round = roundOf(timer)
  const resting = round?.phase === 'break'
  const left = round ? Math.max(0, round.limitMs - ms) : undefined
  const ended = left === 0
  const state = ended ? (resting ? 'Break is over' : 'Time is up') : !running ? 'Paused' : resting ? 'On a break' : 'Studying now'
  return (
    <section aria-label="Current study session" className={`mb-3 rounded-lg border px-4 py-3.5 ${running ? 'border-accent-500 bg-accent-900' : 'border-zinc-700 bg-raised'}`}>
      <div className="flex items-center gap-2 text-[12.5px]">
        <span aria-hidden className={`h-2 w-2 rounded-full ${running ? 'bg-accent-400' : 'bg-zinc-500'}`} />
        <span className={running ? 'text-zinc-100' : 'text-zinc-400'}>{state}</span>
        <span className="ml-auto max-w-[60%] truncate text-zinc-400">{timer.label}</span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        {round && left !== undefined && <span className="text-accent-400"><TimerRing left={left} limit={round.limitMs} running={running} size={44} /></span>}
        <div className="num font-mono text-[28px] leading-none text-zinc-50">{fmtClock(left === undefined ? ms / 1000 : Math.ceil(left / 1000))}</div>
      </div>
      <div className="mt-3 flex gap-2">
        {ended ? (
          <Button size="sm" icon={<Bell size={13} />} onClick={() => window.dispatchEvent(new Event(TIME_UP_EVENT))}>What next?</Button>
        ) : (
          <Button size="sm" icon={running ? <Pause size={13} /> : <Play size={13} />} onClick={running ? pauseTimer : resumeTimer}>{running ? 'Pause' : 'Resume'}</Button>
        )}
        <Button size="sm" variant="primary" icon={<Square size={12} />} onClick={() => window.dispatchEvent(new Event(FINISH_SESSION_EVENT))}>{resting ? 'Stop the break' : 'Finish'}</Button>
      </div>
    </section>
  )
}
