import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2 } from 'lucide-react'
import type { PlaylistVideo, Resource } from '../../types/models'
import { addVideos, moveVideo, removeVideo, setVideoDone, updateVideo } from '../../store/actions'
import { fmtClock, fmtH, parseDuration, parseTitledDurations } from '../../lib/duration'
import { playlistTotals } from '../../lib/workload'
import { Button, IconButton } from '../ui/Button'
import { ProgressBar } from '../ui/Primitives'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'

function VideoRow({ r, v, i, last }: { r: Resource; v: PlaylistVideo; i: number; last: boolean }) {
  const [title, setTitle] = useState(v.title)
  const [len, setLen] = useState(v.sec ? fmtClock(v.sec) : '')
  const confirm = useConfirm()
  const saveLen = () => {
    if (!len.trim()) return v.sec && updateVideo(r.id, v.id, { sec: 0 })
    const m = parseDuration(len)
    if (m === undefined) return setLen(v.sec ? fmtClock(v.sec) : '')
    const sec = Math.round(m * 60)
    if (sec !== v.sec) updateVideo(r.id, v.id, { sec })
    setLen(sec ? fmtClock(sec) : '')
  }
  return (
    <tr className={v.done ? 'text-zinc-500' : ''}>
      <td className="w-8 pl-1">
        <input type="checkbox" className="h-3.5 w-3.5 accent-accent-500" checked={v.done} onChange={(e) => setVideoDone(r.id, v.id, e.target.checked)} aria-label={`Watched ${v.title}`} />
      </td>
      <td className="num w-8 text-[12px] text-zinc-500">{i + 1}</td>
      <td>
        <input className={`w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-[13px] hover:border-zinc-700 focus:border-accent-600 focus:outline-none ${v.done ? 'line-through' : 'text-zinc-200'}`} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== v.title ? updateVideo(r.id, v.id, { title: title.trim() }) : setTitle(v.title)} aria-label="Video title" />
      </td>
      <td className="w-20">
        <input className="num w-full rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-right text-[13px] hover:border-zinc-700 focus:border-accent-600 focus:outline-none" value={len} placeholder="m:ss" onChange={(e) => setLen(e.target.value)} onBlur={saveLen} aria-label="Video length" />
      </td>
      <td className="w-[104px] text-right whitespace-nowrap">
        {v.url && (
          <a href={v.url} target="_blank" rel="noreferrer" className="inline-flex h-6 w-6 items-center justify-center text-zinc-500 hover:text-zinc-100" aria-label="Open video">
            <ExternalLink size={12} />
          </a>
        )}
        <IconButton size="sm" label="Move up" disabled={i === 0} onClick={() => moveVideo(r.id, v.id, -1)}><ArrowUp size={12} /></IconButton>
        <IconButton size="sm" label="Move down" disabled={last} onClick={() => moveVideo(r.id, v.id, 1)}><ArrowDown size={12} /></IconButton>
        <IconButton size="sm" label="Remove video" onClick={async () => (await confirm({ title: 'Remove this video?', message: v.title, confirmLabel: 'Remove', danger: true })) && removeVideo(r.id, v.id)}>
          <Trash2 size={12} />
        </IconButton>
      </td>
    </tr>
  )
}

/** A playlist's videos: tick, reorder, edit, remove, add one or paste many. Works without any YouTube connection. */
export function PlaylistEditor({ r }: { r: Resource }) {
  const toast = useToast()
  const [paste, setPaste] = useState('')
  const [one, setOne] = useState({ title: '', len: '' })
  const parsed = useMemo(() => parseTitledDurations(paste), [paste])
  const t = playlistTotals(r)
  const videos = r.videos ?? []
  const addOne = () => {
    if (!one.title.trim()) return
    const m = one.len.trim() ? parseDuration(one.len) : undefined
    addVideos(r.id, [{ title: one.title.trim(), sec: m ? Math.round(m * 60) : 0 }])
    setOne({ title: '', len: '' })
  }
  return (
    <div className="border-t border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-zinc-400">
        <span><span className="num text-zinc-100">{t.doneCount}</span> of <span className="num">{t.count}</span> watched</span>
        <span>Total <span className="num text-zinc-100">{fmtH(t.totalSec / 60)}</span></span>
        <span>Remaining <span className="num text-zinc-100">{fmtH(t.remainingSec / 60)}</span></span>
        <span className="num">{t.pct}% complete</span>
        <ProgressBar value={t.pct} className="max-w-48" label="Playlist completion" />
      </div>
      {videos.length > 0 ? (
        <div className="max-h-[28rem] overflow-auto">
          <table className="table-compact w-full">
            <tbody>
              {videos.map((v, i) => <VideoRow key={v.id} r={r} v={v} i={i} last={i === videos.length - 1} />)}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-1 text-[12.5px] text-zinc-500">No videos yet. Add them one by one or paste the list.</p>
      )}
      <div className="mt-2 grid gap-2 lg:grid-cols-2">
        <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); addOne() }}>
          <input className="field" placeholder="Video title" value={one.title} onChange={(e) => setOne({ ...one, title: e.target.value })} aria-label="New video title" />
          <input className="field num w-20" placeholder="m:ss" value={one.len} onChange={(e) => setOne({ ...one, len: e.target.value })} aria-label="New video length" />
          <Button type="submit" size="sm" icon={<Plus size={13} />}>Add</Button>
        </form>
        <div>
          <textarea className="field min-h-[34px] font-mono text-[12px]" rows={paste ? 4 : 1} placeholder="Paste a list: one video per line, length at the end" value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Paste videos" />
          {parsed.length > 0 && (
            <div className="mt-1 flex items-center gap-2 text-[12px] text-zinc-400">
              {parsed.length} videos, {fmtH(parsed.reduce((n, v) => n + (v.sec ?? 0), 0) / 60)}
              <Button size="sm" variant="primary" onClick={() => { addVideos(r.id, parsed); toast(`Added ${parsed.length} videos`); setPaste('') }}>Add {parsed.length}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
