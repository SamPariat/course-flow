/** Every note you wrote, in one place: by lecture with the moment it belongs to, and by syllabus topic. */
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, NotebookPen, Search } from 'lucide-react'
import type { Resource } from '../../types/models'
import { useAppData } from '../../store/store'
import { useSubjects } from '../../data/subjects'
import { allNotes, notesAsMarkdown } from '../../lib/notebook'
import { fmtClock } from '../../lib/duration'
import { todayKey } from '../../lib/dates'
import { saveTextFile } from '../../lib/platform'
import { Button } from '../ui/Button'
import { EmptyState, Select } from '../ui/Primitives'
import { Markdown } from '../ui/Markdown'
import { useToast } from '../ui/Toast'
import { lectureLink } from './shared'

export function NotesView({ lists }: { lists: Resource[] }) {
  const data = useAppData()
  const subjects = useSubjects()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const subject = params.get('subject') ?? ''
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })
  const every = useMemo(() => allNotes(data, lists), [data, lists])
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return every.filter((g) => !subject || g.subjectId === subject)
      .map((g) => ({ ...g, notes: g.notes.filter((n) => words.every((w) => `${g.title} ${g.context} ${n.text}`.toLowerCase().includes(w))) }))
      .filter((g) => g.notes.length)
  }, [every, q, subject])
  const total = shown.reduce((n, g) => n + g.notes.length, 0)

  if (!every.length) {
    return (
      <EmptyState icon={<NotebookPen size={22} />} title="No notes yet">
        Notes you write while watching a lecture, or on a topic’s page, are collected here.
      </EmptyState>
    )
  }
  return (
    <div className="mt-3 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="field flex min-w-0 flex-1 basis-56 items-center gap-2 sm:max-w-sm">
          <Search size={15} className="shrink-0 text-zinc-500" aria-hidden />
          <input type="search" aria-label="Search your notes" placeholder="Search your notes" value={q} onChange={(e) => set('q', e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <Select aria-label="Subject" value={subject} onChange={(e) => set('subject', e.target.value)}>
          <option value="">All subjects</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Button size="sm" className="ml-auto" icon={<Download size={14} />} disabled={!total} onClick={async () => {
          const r = await saveTextFile(`courseflow-notes-${todayKey()}.md`, notesAsMarkdown(shown), 'text/markdown')
          if (r === 'saved') toast('Notes saved')
          else toast(r === 'declined' ? 'Download cancelled' : 'Downloads are not available here.', r === 'declined' ? 'info' : 'error')
        }}>Download</Button>
      </div>
      <p role="status" className="text-[12.5px] text-zinc-500">{total} {total === 1 ? 'note' : 'notes'}{q || subject ? ' found' : ''}</p>
      <ul className="space-y-3">
        {shown.map((g) => (
          <li key={g.key} className="card px-4 py-3">
            <h2 className="text-[14.5px] font-medium text-zinc-100"><Link to={g.to} className="hover:underline">{g.title}</Link></h2>
            <p className="text-[12.5px] text-zinc-500">{g.context}</p>
            <ul className="mt-2 space-y-1.5">
              {g.notes.map((n) => (
                <li key={n.id} className="flex items-start gap-3 text-[13.5px] text-zinc-300">
                  {n.sec !== undefined && g.lecture && (
                    <Link to={`${lectureLink(g.lecture.resId, g.lecture.videoId)}&t=${n.sec}`} aria-label={`Play from ${fmtClock(n.sec)}`} className="num shrink-0 rounded border border-zinc-700 px-1.5 text-[12px] leading-6 text-accent-300 hover:border-accent-500">{fmtClock(n.sec)}</Link>
                  )}
                  <div className="min-w-0 flex-1 break-words">{n.sec === undefined ? <Markdown text={n.text} /> : n.text}</div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="py-6 text-center text-[13.5px] text-zinc-500">No note has these words.</p>}
    </div>
  )
}
