import { Link } from 'react-router-dom'
import { useSubjectNumbers } from '../../courseplanner/useSubjectNumbers'
import { useSubjects } from '../../data/subjects'
import { fmtH } from '../../lib/duration'
import { ProgressBar } from '../ui/Primitives'
import { Panel, PanelLink } from './Panel'

export function CoursesPanel({ className = '' }: { className?: string }) {
  const subjects = useSubjects()
  const numbersFor = useSubjectNumbers({ books: false })
  return (
    <Panel icon="book-open" fold id="courses-h" title="Your courses" className={className} action={<PanelLink to="/subjects">View all</PanelLink>}>
      {!subjects.length ? <p className="text-[13px] text-zinc-500">Add a subject to see its progress here.</p> : (
        <ul className="space-y-2">
          {subjects.slice(0, 6).map((s) => {
            // Real figures: hours of lectures watched where the subject has a course, else topics ticked.
            const n = numbersFor?.(s.id)
            const byHours = !!n && n.hours > 0
            const pct = !n ? 0 : byHours ? Math.round((n.watched / n.hours) * 100) : n.topics.total ? Math.round((n.topics.done / n.topics.total) * 100) : 0
            const detail = !n ? '' : byHours ? `${fmtH((n.hours - n.watched) * 60)} of lectures left` : n.topics.total ? `${n.topics.done} of ${n.topics.total} topics` : 'no lectures or topics yet'
            return (
              <li key={s.id}>
                <Link to={`/subjects/${encodeURIComponent(s.id)}`} className="group flex min-h-11 items-center gap-3 rounded-md hover:bg-raised">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-[13.5px] text-zinc-100">{s.name}</span>
                      <span className="num shrink-0 text-[12px] text-zinc-500">{detail}</span>
                    </span>
                    <ProgressBar value={pct} className="mt-1.5" label={`${s.name}: ${pct}% ${byHours ? 'of the lectures watched' : 'of the topics done'}`} />
                  </span>
                  <span className="num w-10 shrink-0 text-right text-[13px] font-medium text-zinc-200">{pct}%</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
