import { useState } from 'react'
import { Link } from 'react-router-dom'
import { removeShared, shareCourse, type SharedCourse } from '../../sync/group'
import { useSlice } from '../../store/store'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { EmptyState, Select } from '../ui/Primitives'
import { useToast } from '../ui/Toast'
import { addCourse, courseOf } from './shareCourse'

export function Courses({ items, owner }: { items: SharedCourse[]; owner: boolean }) {
  const toast = useToast()
  const confirm = useConfirm()
  const subjects = useSlice('subjects')
  const syllabi = useSlice('syllabi')
  const shareable = subjects.filter((s) => syllabi[s.id]?.units.length)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState<Record<string, string>>({})
  return (
    <div className="space-y-4">
      {owner && (
        <form className="card card-pad flex flex-wrap items-end gap-2" onSubmit={async (e) => {
          e.preventDefault()
          const payload = courseOf(pick)
          if (!payload) return toast('That subject has no syllabus to share', 'error')
          setBusy(true)
          const err = await shareCourse(payload.name, payload)
          setBusy(false)
          if (err) return toast(err, 'error')
          setPick(''); toast('Shared')
        }}>
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="share-pick">Subject to share</label>
            <Select id="share-pick" className="w-full" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a subject</option>
              {shareable.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <Button size="sm" variant="primary" type="submit" disabled={busy || !pick}>Share this subject</Button>
          <p className="w-full text-[12.5px] text-zinc-500">Shares a copy of its units and topics only, not your progress, notes or questions.</p>
        </form>
      )}
      {!items.length && <EmptyState compact title="No shared courses yet">{owner ? 'Share a subject above.' : 'Syllabi the owner shares appear here.'}</EmptyState>}
      {items.map((c) => {
        const topics = c.payload.units?.reduce((n, u) => n + u.topics.length, 0) ?? 0
        return (
          <div key={c.id} data-testid="shared-course" className="card card-pad flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="section-title">{c.title}</h2>
              <p className="text-[13px] text-zinc-500">{c.payload.units?.length ?? 0} units, {topics} topics</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {added[c.id] ? (
                <Link className="text-[13px] text-accent-400 underline" to={`/subjects/${added[c.id]}`}>Added. Open it</Link>
              ) : (
                <Button size="sm" onClick={() => { setAdded((a) => ({ ...a, [c.id]: addCourse(c.payload) })); toast(`${c.title} added to your subjects`) }}>Add to my subjects</Button>
              )}
              {owner && (
                <Button size="sm" variant="ghost" aria-label={`Stop sharing ${c.title}`} onClick={async () => {
                  if (!(await confirm({ title: 'Stop sharing this course?', message: 'Copies people already added stay with them.', confirmLabel: 'Stop sharing', danger: true }))) return
                  const err = await removeShared('shared_courses', c.id)
                  if (err) toast(err, 'error')
                }}>Stop sharing</Button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
