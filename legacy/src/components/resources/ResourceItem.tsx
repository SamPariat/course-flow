import { useOwnFile } from '../../lib/ownFiles'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, ExternalLink, FolderOpen, Pencil, Trash2 } from 'lucide-react'
import type { ItemStatus, Resource } from '../../types/models'
import { useSlice } from '../../store/store'
import { setResourceStatus } from '../../store/actions'
import { buildIndex, topicLabel } from '../../lib/derive'
import { fmtH } from '../../lib/duration'
import { playlistTotals, PRIORITY_LABEL } from '../../lib/workload'
import { IconButton } from '../ui/Button'
import { Badge, ProgressBar, SubjectTag } from '../ui/Primitives'
import { BookmarkButton } from '../common/BookmarkButton'
import { ITEM_STATUS_LABEL, RESOURCE_TYPE_ICON, RESOURCE_TYPE_LABEL } from './resourceMeta'
import { PlaylistEditor } from './PlaylistEditor'

/** One resource as a compact row; playlists expand to their videos. */
export function ResourceItem({ r, onEdit, onDelete, showSubject = true }: { r: Resource; onEdit: () => void; onDelete: () => void; showSubject?: boolean }) {
  const syllabi = useSlice('syllabi')
  const [open, setOpen] = useState(false)
  const kept = useOwnFile(r.id)
  const Icon = RESOURCE_TYPE_ICON[r.type]
  const topic = r.topicId ? buildIndex(syllabi).byTopic.get(r.topicId)?.topic : undefined
  const isList = r.type === 'playlist'
  const t = isList ? playlistTotals(r) : undefined
  const minutes = isList ? (t!.totalSec / 60) : r.durationMin
  return (
    <li className="group">
      <div className="flex items-start gap-2.5 px-3 py-2 hover:bg-white/[0.02]">
        {isList ? (
          <button type="button" onClick={() => setOpen((v) => !v)} className="-mx-1 -mt-0.5 -mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100" aria-expanded={open} aria-label={open ? 'Hide videos' : 'Show videos'}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-zinc-500"><Icon size={15} strokeWidth={1.75} /></span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            {r.url ? (
              <a href={r.url} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 text-[13.5px] font-medium hover:underline ${r.status === 'completed' ? 'text-zinc-400' : 'text-zinc-100'}`}>
                {r.title} <ExternalLink size={11} className="text-zinc-500" />
              </a>
            ) : (
              <span className={`text-[13.5px] font-medium ${r.status === 'completed' ? 'text-zinc-400' : 'text-zinc-100'}`}>{r.title}</span>
            )}
            {r.priority && r.priority !== 'normal' && <Badge tone={r.priority === 'high' ? 'amber' : 'neutral'}>{PRIORITY_LABEL[r.priority]} priority</Badge>}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-zinc-500">
            {showSubject && <SubjectTag id={r.subjectId} />}
            <span>{RESOURCE_TYPE_LABEL[r.type]}</span>
            {topic && <Link to={`/topics/${topic.id}`} className="max-w-80 truncate hover:text-zinc-300 hover:underline">{topicLabel(topic)}</Link>}
            {r.chapter && <span>Ch. {r.chapter}</span>}
            {r.pages ? <span className="num">{r.pages} pages</span> : null}
            {r.questions ? <span className="num">{r.questions} questions</span> : null}
            {minutes ? <span className="num text-zinc-400">{fmtH(minutes)}</span> : !isList && <span>no duration yet</span>}
            {kept && (
              <a href={kept.url} target="_blank" rel="noopener noreferrer" download={kept.show ? undefined : kept.name} className="inline-flex min-w-0 items-center gap-1 font-medium text-zinc-200 underline underline-offset-2">
                <FolderOpen size={11} aria-hidden /> <span className="max-w-56 truncate">Open {kept.name}</span>
              </a>
            )}
            {!kept && r.fileRef && <span className="inline-flex min-w-0 items-center gap-1" title={r.fileRef}><FolderOpen size={11} /> <span className="max-w-56 truncate">{r.fileRef}</span></span>}
          </div>
          {isList && t && (
            <div className="mt-1 flex max-w-md items-center gap-2 text-[12px] text-zinc-500">
              <ProgressBar value={t.pct} label="Playlist completion" />
              <span className="num shrink-0">{t.doneCount}/{t.count} · {fmtH(t.remainingSec / 60)} left</span>
            </div>
          )}
          {r.notes && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-zinc-400">{r.notes}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {!isList && (
            <select
              className="h-6 rounded-sm border border-zinc-700 bg-zinc-950 px-1 text-[12px] text-zinc-300 focus:border-accent-600 focus:outline-none"
              value={r.status}
              onChange={(e) => setResourceStatus(r.id, e.target.value as ItemStatus)}
              aria-label={`Status of ${r.title}`}
            >
              {(Object.keys(ITEM_STATUS_LABEL) as ItemStatus[]).map((s) => <option key={s} value={s}>{ITEM_STATUS_LABEL[s]}</option>)}
            </select>
          )}
          <BookmarkButton kind="resource" id={r.id} size="sm" />
          <IconButton size="sm" label="Edit resource" onClick={onEdit}><Pencil size={13} /></IconButton>
          <IconButton size="sm" label="Delete resource" onClick={onDelete}><Trash2 size={13} /></IconButton>
        </div>
      </div>
      {isList && open && <PlaylistEditor r={r} />}
    </li>
  )
}
