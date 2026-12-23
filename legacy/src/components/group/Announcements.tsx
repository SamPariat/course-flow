import { useState } from 'react'
import { postAnnouncement, removeShared, type Announcement } from '../../sync/group'
import { fmtDateTime } from '../../lib/dates'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { Markdown } from '../ui/Markdown'
import { EmptyState } from '../ui/Primitives'
import { useToast } from '../ui/Toast'

export function Announcements({ items, owner }: { items: Announcement[]; owner: boolean }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-4">
      {owner && (
        <form className="card card-pad space-y-2" onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          const err = await postAnnouncement(title.trim(), body.trim())
          setBusy(false)
          if (err) return toast(err, 'error')
          setTitle(''); setBody(''); toast('Posted')
        }}>
          <div>
            <label className="label" htmlFor="an-title">Title</label>
            <input id="an-title" className="field" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="an-body">Message</label>
            <textarea id="an-body" className="field min-h-20 py-1.5" maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <Button size="sm" variant="primary" type="submit" disabled={busy || !title.trim()}>Post</Button>
        </form>
      )}
      {!items.length && <EmptyState compact title="No announcements yet">{owner ? 'Post one above and everyone on your list sees it.' : 'Anything the owner posts appears here.'}</EmptyState>}
      {items.map((a) => (
        <article key={a.id} className="card card-pad">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="section-title">{a.title}</h2>
            <span className="text-[12px] text-zinc-500">{fmtDateTime(a.created_at)}</span>
          </div>
          {a.body && <Markdown text={a.body} className="mt-2 text-[14px]" />}
          {owner && (
            <Button size="sm" variant="ghost" className="mt-2" aria-label={`Delete announcement ${a.title}`} onClick={async () => {
              if (!(await confirm({ title: 'Delete this announcement?', message: a.title, confirmLabel: 'Delete', danger: true }))) return
              const err = await removeShared('announcements', a.id)
              if (err) toast(err, 'error')
            }}>Delete</Button>
          )}
        </article>
      ))}
    </div>
  )
}
