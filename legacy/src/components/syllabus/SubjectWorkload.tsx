import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, Link2, Play } from 'lucide-react'
import type { ID, Priority, SubjectId, Syllabus, Topic } from '../../types/models'
import { useAppData } from '../../store/store'
import { mergeTopics, setTopicDetails } from '../../store/actions'
import { repeatedTopics } from '../../lib/topicWork'
import { useToast } from '../ui/Toast'
import { groupName, statusOf, topicLabel, topicName, topicUnderHeading, unitDisplay } from '../../lib/derive'
import { PRIORITY_LABEL } from '../../lib/workload'
import { fmtDay } from '../../lib/dates'
import { plural } from '../../lib/text'
import { lectureName } from '../../lib/classroom'
import { lectureTitle } from '../../lib/planWords'
import type { LectureRef, SubjectNumbers, UnitNumbers } from '../../lib/subjectNumbers'
import { useSubjectNumbers } from '../../courseplanner/useSubjectNumbers'
import { useClassroomPlaylists } from '../../courseplanner/useClassroomPlaylists'
import { lectureLink } from '../classroom/shared'
import { ProgressBar } from '../ui/Primitives'
import { Button, ButtonLink } from '../ui/Button'
import { StatusToggle } from './SyllabusTree'

/** Hours to one decimal ("10.7 h"), as units are short enough for it to matter. */
const hrs = (h: number) => `${Math.round(h * 10) / 10} h`
const count = (n: number, what: string) => `${n.toLocaleString('en-IN')} ${what}${n === 1 ? '' : 's'}`
const quiet = 'text-zinc-300 underline decoration-zinc-700 underline-offset-4 hover:text-zinc-50 hover:decoration-zinc-400'

/** The one lecture to play now in this subject, and what is left of it. */
function NextLecture({ n, subjectId, name }: { n: SubjectNumbers; subjectId: SubjectId; name?: string }) {
  const unit = n.next && n.units.find((u) => u.next?.videoId === n.next!.videoId && u.next.resId === n.next!.resId)
  const left = Math.max(0, n.hours - n.watched)
  const exam = n.exam
    ? <>Exam on {fmtDay(n.exam.date)}, in {plural(n.exam.days, 'day')}.</>
    : <Link to={`/subjects/${subjectId}?tab=marks`} className={quiet}>Add your exam date</Link>
  if (!n.lectures.total)
    return (
      <section aria-label="Lectures" className="card flex flex-wrap items-center justify-between gap-4 p-5 sm:px-7">
        <p className="text-[14px] text-zinc-300">No lectures are set up for this subject. {exam}</p>
        <ButtonLink variant="primary" to="/course-planner">Set up your courses</ButtonLink>
      </section>
    )
  return (
    <section aria-label="What is next" className="card flex flex-wrap items-end justify-between gap-x-8 gap-y-5 p-5 sm:p-7">
      <div className="min-w-0 flex-1 basis-80">
        <p className="text-[14px] text-zinc-400">{!n.next ? 'Lectures' : unit ? 'Next lecture' : n.split ? 'Next lecture, before Unit 1' : 'Next lecture'}</p>
        <h2 className="mt-1 font-[family-name:var(--font-display)] text-[26px] leading-[1.15] text-zinc-50 text-balance sm:text-[34px]">{n.next ? name ?? 'Your next lecture' : 'All watched'}</h2>
        <p className="mt-3 text-[14px] text-zinc-300">
          {n.lectures.done.toLocaleString('en-IN')} of {n.lectures.total.toLocaleString('en-IN')} lectures watched, {hrs(left)} left. {exam}
        </p>
      </div>
      {n.next && <ButtonLink variant="primary" icon={<Play size={16} fill="currentColor" />} to={lectureLink(n.next.resId, n.next.videoId)}>Play lecture</ButtonLink>}
    </section>
  )
}

/** What a unit holds, in words. Watched hours and done questions are only mentioned once there are some. */
function unitLine(un: UnitNumbers | undefined, topics: number): string {
  if (!un) return plural(topics, 'topic')
  const parts = [
    un.hours > 0 && (un.watched > 0.05 ? `${hrs(un.watched)} of ${hrs(un.hours)} watched` : `${hrs(un.hours)} of lectures`),
    un.questions.total > 0 && (un.questions.done ? `${un.questions.done} of ${count(un.questions.total, 'question')} done` : count(un.questions.total, 'question')),
    un.topics.done ? `${un.topics.done} of ${plural(un.topics.total, 'topic')} done` : plural(un.topics.total, 'topic'),
  ]
  return parts.filter(Boolean).join(', ')
}

/** Topics in order, together under the syllabus heading they share, so it is said once. A heading over one topic stays in its name. */
function byHeading(topics: Topic[]): { heading?: string; topics: Topic[] }[] {
  const out: { heading?: string; topics: Topic[] }[] = []
  topics.forEach((t, i) => {
    const heading = t.group && (topics[i - 1]?.group === t.group || topics[i + 1]?.group === t.group) ? groupName(t.group) : undefined
    const last = out[out.length - 1]
    if (last && last.heading === heading) last.topics.push(t)
    else out.push({ heading, topics: [t] })
  })
  return out
}

function TopicRow({ topic, lecture, grouped }: { topic: Topic; lecture?: LectureRef; grouped: boolean }) {
  const data = useAppData()
  const meta = data.topicMeta[topic.id]
  const priority = meta?.priority ?? 'normal'
  const status = statusOf(data.progress, topic.id)
  return (
    <li className="group/row flex min-h-11 items-center gap-2 border-t border-zinc-800/70 pr-2 pl-4 first:border-t-0">
      <Link to={`/topics/${topic.id}`} className={`min-w-0 flex-1 py-2 text-[14px] hover:underline ${status === 'completed' ? 'text-zinc-500' : 'text-zinc-100'}`}>{grouped ? topicUnderHeading(topic) : topicLabel(topic)}</Link>
      {meta?.dependsOn?.length ? <span title={`Study after ${meta.dependsOn.length} other topic(s)`} className="shrink-0 text-zinc-500"><Link2 size={13} /></span> : null}
      {/* A priority you set always shows. "Normal" waits until you point at the row, so it is not repeated down the list. */}
      <select
        className={`h-8 shrink-0 rounded-md border border-transparent bg-transparent text-[12.5px] hover:border-zinc-700 focus:border-zinc-400 focus:outline-none max-sm:h-11 ${priority === 'high' ? 'text-warn' : 'text-zinc-400'} ${priority === 'normal' ? 'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-60' : ''}`}
        value={priority}
        onChange={(e) => setTopicDetails(topic.id, { priority: e.target.value as Priority })}
        aria-label={`Priority of ${topicName(topic)}`}
      >
        {(['high', 'normal', 'low'] as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
      </select>
      {lecture && (
        <Link to={lectureLink(lecture.resId, lecture.videoId)} aria-label={`Lecture for ${topicName(topic)}`} title="Play the first lecture on this topic" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-300 hover:bg-white/[0.07] hover:text-zinc-50 max-sm:h-11 max-sm:w-11">
          <Play size={14} fill="currentColor" />
        </Link>
      )}
      <StatusToggle topicId={topic.id} status={status} title={topicName(topic)} />
    </li>
  )
}

/** Topics the syllabus lists more than once. */
function Repeats({ subjectId, syllabus }: { subjectId: SubjectId; syllabus: Syllabus }) {
  const toast = useToast()
  const twice = repeatedTopics(syllabus)
  if (!twice.length) return null
  const merge = () => {
    const undo = twice.map((x) => mergeTopics(subjectId, x.keep.id, x.extra.map((t) => t.id)))
    toast(`${plural(twice.length, 'topic')} merged`, 'success', { label: 'Undo', run: () => undo.reverse().forEach((u) => u()) })
  }
  return (
    <section aria-label="Repeated topics" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-700 px-4 py-3 sm:px-5">
      <p className="min-w-0 flex-1 basis-64 text-[13.5px] text-zinc-300">This syllabus lists {twice.map((x) => topicName(x.keep)).join(' and ')} more than once.</p>
      <Button size="sm" onClick={merge}>Merge them, keeping ticks and notes</Button>
    </section>
  )
}

/** One subject: the next lecture, then its units. Each unit says what it holds, and opens to its topics. */
export function SubjectWorkload({ subjectId, syllabus, focusUnit }: { subjectId: SubjectId; syllabus: Syllabus; focusUnit?: ID }) {
  const data = useAppData()
  const n = useSubjectNumbers()?.(subjectId)
  const playlists = useClassroomPlaylists()
  const nextName = n?.next && playlists?.find((r) => r.id === n.next!.resId)?.videos?.find((v) => v.id === n.next!.videoId)?.title
  const unitNumbers = new Map(n?.units.map((u) => [u.id, u]))
  // One unit is open at a time: the one asked for, else the first that is not finished.
  const [open, setOpen] = useState<ID | undefined>(() => focusUnit ?? (syllabus.units.find((u) => u.topics.some((t) => statusOf(data.progress, t.id) !== 'completed')) ?? syllabus.units[0])?.id)

  return (
    <div className="space-y-4">
      {n ? <NextLecture n={n} subjectId={subjectId} name={nextName ? lectureTitle(lectureName(nextName).name) : undefined} />
        : <section aria-busy="true" className="card min-h-[150px] p-5 text-[13px] text-zinc-500 sm:p-7">Counting your lectures and questions…</section>}

      <Repeats subjectId={subjectId} syllabus={syllabus} />

      <ul className="space-y-3" aria-label="Units">
        {syllabus.units.map((u) => {
          const un = unitNumbers.get(u.id)
          const isOpen = open === u.id
          const play = un?.next ?? un?.first
          return (
            <li key={u.id} data-unit className="card">
              <h3>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? undefined : u.id)} className="flex min-h-16 w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left hover:bg-white/[0.03] sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-[family-name:var(--font-display)] text-[19px] leading-snug text-zinc-50">{unitDisplay(u)}</span>
                    <span className="num mt-0.5 block text-[13px] text-zinc-400">{unitLine(un, u.topics.length)}</span>
                    {/* Some syllabi number their units and give no names: say what is inside. */}
                    {!u.title && !isOpen && <span className="mt-0.5 block truncate text-[13px] text-zinc-500">{u.topics.slice(0, 4).map(topicName).join(', ')}</span>}
                    {un && un.watched > 0.05 && <ProgressBar value={(un.watched / un.hours) * 100} className="mt-2 max-w-sm" label={`${u.label}: lectures watched`} />}
                  </span>
                  <ChevronDown size={18} aria-hidden className={`shrink-0 text-zinc-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
              </h3>
              {isOpen && (
                <div className="px-4 pb-4 sm:px-5 sm:pb-5">
                  {(play || !!un?.questions.total) && (
                    <p className="mb-3 flex flex-wrap items-center gap-x-6 text-[13.5px]">
                      {play && <Link to={lectureLink(play.resId, play.videoId)} className={`flex min-h-9 items-center gap-2 max-sm:min-h-11 ${quiet}`}><Play size={13} fill="currentColor" aria-hidden />{un?.lectures.done ? 'Continue this unit’s lectures' : 'Play this unit’s first lecture'}</Link>}
                      {!!un?.questions.total && <Link to={`/questions?subject=${encodeURIComponent(subjectId)}`} className={`flex min-h-9 items-center max-sm:min-h-11 ${quiet}`}>Open the question bank</Link>}
                    </p>
                  )}
                  <div className="space-y-3">
                    {byHeading(u.topics).map((g) => (
                      <section key={g.topics[0].id} aria-label={g.heading}>
                        {g.heading && <h4 className="mb-1.5 text-[13px] font-medium text-zinc-300">{g.heading}</h4>}
                        <ul className="rounded-lg border border-zinc-800">
                          {g.topics.map((t) => <TopicRow key={t.id} topic={t} lecture={un?.topicLecture[t.id]} grouped={!!g.heading} />)}
                        </ul>
                      </section>
                    ))}
                  </div>
                  {!!un?.sharedWith.length && <p className="mt-2 text-[12.5px] text-zinc-500">Some of its lectures also teach {un.sharedWith.join(' and ')}.</p>}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {n && n.split && n.outside > 0.05 && (
        <section className="card px-4 py-3.5 sm:px-5" aria-label="Lectures outside the syllabus">
          <h3 className="font-[family-name:var(--font-display)] text-[19px] leading-snug text-zinc-50">Not in the syllabus</h3>
          <p className="num mt-0.5 text-[13px] text-zinc-400">{hrs(n.outside)} of your course’s lectures teach none of these units{n.outsideWatched > 0.05 ? `, ${hrs(n.outsideWatched)} watched` : ''}.</p>
          {n.outsideWatched > 0.05 && <ProgressBar value={(n.outsideWatched / n.outside) * 100} className="mt-2 max-w-sm" label="Lectures outside the syllabus watched" />}
        </section>
      )}
      {n && n.lectures.total > 0 && !n.split && (
        <p className="text-[12.5px] text-zinc-500">These lectures are grouped by course section, not by syllabus unit, so lecture figures are shown for the whole subject only.</p>
      )}
    </div>
  )
}
