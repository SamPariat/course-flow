import { Link } from 'react-router-dom'
import { useGroup } from '../../sync/group'

/** Dashboard: the latest announcement and any test still to take. Nothing where there is no group, or nothing to say. */
export function GroupPanel() {
  const { userId, role, data } = useGroup()
  if (!role || !data) return null
  const latest = data.announcements[0]
  const waiting = role === 'student' ? data.assignments.filter((a) => !a.closed && !data.results.some((r) => r.assignment_id === a.id && r.user_id === userId)).length : 0
  if (!latest && !waiting) return null
  return (
    <section data-testid="group-panel" aria-label="From your group" className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        {latest && <p className="text-[14px] font-medium break-words text-zinc-100">{latest.title}</p>}
        {waiting > 0 && <p className="text-[13px] text-zinc-400">{waiting} {waiting === 1 ? 'test' : 'tests'} to take</p>}
      </div>
      <Link to={waiting > 0 && !latest ? '/group?tab=tests' : '/group'} className="text-[13px] font-medium text-accent-400 underline underline-offset-2">Open Group</Link>
    </section>
  )
}
