import { Link } from 'react-router-dom'
import { useAppData } from '../../store/store'
import { useSubjects } from '../../data/subjects'
import { comingUp, KIND_LABEL } from '../../lib/assessments'
import { addDays, fmtDay, fmtWeekday, todayKey } from '../../lib/dates'
import { courseName } from '../../lib/planWords'
import { fmtH } from '../../lib/duration'
import type { CfSummary } from '../../courseplanner/useCourseSummary'
import { Panel, PanelLink } from './Panel'

interface Entry { key: string; title: string; detail: string; to: string; overdue?: boolean; hours?: number; late?: string }

/** A timeline by date: what tomorrow holds, then exams, tests and assignments. */
export function ComingUp({ cf, className = '' }: { cf: CfSummary | null | undefined; className?: string }) {
  const data = useAppData()
  const subjects = useSubjects()
  const today = todayKey()
  const tomorrow = addDays(today, 1)
  const short = (id: string) => { const x = subjects.find((y) => y.id === id); return x?.short || x?.name || '' }
  const dated: (Entry & { date: string })[] = [
    ...(cf?.exams ?? []).map((x) => ({ key: `exam:${x.name}:${x.date}`, title: `${courseName(x.name)} exam`, detail: 'Exam', date: x.date, to: '/course-planner', late: cf?.examRisk.some((r) => r.date === x.date && r.name === x.name) ? 'planned to finish after it' : undefined })),
    ...comingUp(data.prefs.assessments, today).map((a) => ({ key: a.id, title: a.title, detail: [short(a.subjectId), KIND_LABEL[a.kind]].filter(Boolean).join(' '), date: a.date, to: `/subjects/${encodeURIComponent(a.subjectId)}?tab=marks`, overdue: a.overdue })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)

  const lectures = [tomorrow].flatMap((date) => {
    const left = (cf?.week[date] ?? []).filter((x) => !x.done)
    if (!left.length) return []
    const what = cf?.planBy === 'sections' ? 'section' : 'course'
    return [{ key: `plan:${date}`, date, title: `${left.length} ${what}${left.length === 1 ? '' : 's'}`, detail: cf?.planBy === 'sections' ? '' : left.map((x) => courseName(x.title)).join(', '), to: '/course-planner', hours: left.reduce((n, x) => n + x.hrs, 0) }]
  })

  const byDate = new Map<string, (Entry & { date: string })[]>()
  for (const e of [...lectures, ...dated].sort((a, b) => a.date.localeCompare(b.date))) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e])
  const when = (date: string) => {
    const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000)
    return days === 0 ? 'today' : days === 1 ? 'tomorrow' : days > 0 ? `in ${days} days` : days === -1 ? 'yesterday' : `${-days} days ago`
  }

  return (
    <Panel icon="flag" id="up-h" title="Coming up" className={className} action={<PanelLink to="/course-planner">Calendar</PanelLink>}>
      {!byDate.size ? <p className="text-[13px] text-zinc-500">{cf === undefined ? 'Loading…' : 'Nothing dated yet. Add exam dates in Course Planner, or assignments and tests on a subject’s page.'}</p> : (
        <ol className="space-y-3">
          {[...byDate].map(([date, entries]) => (
            <li key={date} className="relative pl-5">
              <span aria-hidden className={`absolute top-1.5 left-0 h-2.5 w-2.5 rounded-full ${entries.some((e) => e.overdue) ? 'bg-warn' : entries.some((e) => e.detail === 'Exam') ? 'bg-zinc-100' : 'bg-zinc-600'}`} />
              <span aria-hidden className="absolute top-5 bottom-[-12px] left-[4.5px] w-px bg-zinc-800" />
              <p className="text-[12px] text-zinc-400">{fmtWeekday(date)}, {fmtDay(date)}, {when(date)}</p>
              <ul className="mt-0.5">
                {entries.map((e) => (
                  <li key={e.key}>
                    <Link to={e.to} className="flex min-h-9 items-center gap-3 rounded-md py-1 hover:bg-raised max-md:min-h-11">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] text-zinc-100">{e.title}</span>
                        <span className="block truncate text-[12px] text-zinc-500">{e.detail === 'Exam' ? (e.late ?? '') : e.detail}{e.overdue ? ', overdue' : ''}</span>
                      </span>
                      {e.hours !== undefined && <span className="num shrink-0 text-[12.5px] text-zinc-400">{fmtH(e.hours * 60)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}
