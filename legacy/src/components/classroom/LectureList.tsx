/** One course or playlist: its lectures by chapter, section or unit, each with its tick and length, and a search box. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Play } from 'lucide-react'
import type { PlaylistVideo, Resource, Unit } from '../../types/models'
import { useAppData } from '../../store/store'
import { updateVideo } from '../../store/actions'
import { lectureName, lengthText, resumeIn } from '../../lib/classroom'
import { norm } from '../../lib/text'
import { Button, ButtonLink } from '../ui/Button'
import { ProgressBar, Segmented, Select } from '../ui/Primitives'
import { useMorph } from '../../lib/morph'
import { lectureLink, PaidTag, toggleWatched } from './shared'
import { MyFilesDialog } from './MyFiles'

type Group = { id: string; title: string; videos: PlaylistVideo[] }

export function LectureList({ res }: { res: Resource }) {
  const data = useAppData()
  const navigate = useNavigate()
  const grow = useMorph()
  const [params, setParams] = useSearchParams()
  const own = !res.id.startsWith('plan:')
  const videos = res.videos ?? []
  const units: Unit[] = useMemo(() => data.syllabi[res.subjectId]?.units ?? [], [data.syllabi, res.subjectId])
  const topics = useMemo(() => new Map(units.flatMap((u) => u.topics.map((x) => [x.id, { label: `${x.number ? `${x.number} ` : ''}${x.title}`, unit: u.id }] as const))), [units])
  const unitOf = (v: PlaylistVideo) => v.unitId ?? (v.topicIds?.[0] ? topics.get(v.topicIds[0])?.unit : undefined)
  const [view, setView] = useState<'unit' | 'order'>('unit')
  const [editing, setEditing] = useState(false)
  const [filing, setFiling] = useState(false)
  const q = params.get('q') ?? ''
  const at = params.get('at') ?? undefined

  // Planner courses come with their chapter or section; your own playlists are grouped by syllabus unit.
  const groups = useMemo((): Group[] => {
    if (!own) {
      const out: Group[] = []
      for (const v of videos) {
        const title = v.section ?? 'Lectures'
        const last = out[out.length - 1]
        if (last?.title === title) last.videos.push(v)
        else out.push({ id: title, title, videos: [v] })
      }
      return out
    }
    if (view === 'order') return [{ id: 'all', title: '', videos }]
    const g = units.map((u) => ({ id: u.id, title: `${u.label}: ${u.title}`, videos: videos.filter((v) => unitOf(v) === u.id) })).filter((x) => x.videos.length)
    const rest = videos.filter((v) => !units.some((u) => u.id === unitOf(v)))
    if (rest.length) g.push({ id: 'none', title: 'Not under a syllabus topic', videos: rest })
    return g
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos, units, topics, view, own])

  const words = norm(q).split(' ').filter(Boolean)
  const found = (v: PlaylistVideo) => { const hay = norm(`${v.title} ${v.section ?? ''}`); return words.every((w) => hay.includes(w)) }
  const shown = words.length ? groups.map((g) => ({ ...g, videos: g.videos.filter(found) })).filter((g) => g.videos.length) : groups

  const start = () => (groups.find((g) => g.videos.some((v) => v.id === at)) ?? groups.find((g) => g.videos.some((v) => !v.done)))?.id
  const [open, setOpen] = useState<Set<string>>(() => new Set([start() ?? '']))
  const isOpen = (g: Group) => !g.title || words.length > 0 || open.has(g.id)
  const flip = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  // Coming back from a lecture: show the place you left.
  const here = useRef<HTMLLIElement>(null)
  useEffect(() => { if (at) here.current?.scrollIntoView({ block: 'center' }) }, [at])

  const done = videos.filter((v) => v.done).length
  const left = videos.reduce((n, v) => n + (v.done ? 0 : v.sec), 0)
  const paid = videos.filter((v) => v.paid).length
  const next = videos.length ? resumeIn(res, data.classroom) : undefined
  const channel = own ? res.notes?.replace(/^YouTube playlist by /, '').replace(/\.$/, '') : res.notes
  const linkTo = (v: PlaylistVideo) => `${lectureLink(res.id, v.id)}${q ? `&q=${encodeURIComponent(q)}` : ''}`
  // Remember the lecture on this entry of the history too, so the browser's Back button lands on it.
  const openLecture = (e: React.MouseEvent, v: PlaylistVideo) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const remember = () => setParams((p) => { p.set('at', v.id); return p }, { replace: true })
    grow(e, linkTo(v), `lecture:${res.id}:${v.id}`, remember)
    if (e.defaultPrevented) return
    e.preventDefault()
    remember()
    window.setTimeout(() => navigate(linkTo(v)), 0)
  }

  const row = (v: PlaylistVideo) => {
    const { num, name } = lectureName(v.title)
    return (
      <li key={v.id} ref={v.id === at ? here : undefined} data-testid="lecture-row" data-morph className={`flex items-start gap-2.5 px-3 py-2 hover:bg-white/[0.02] ${v.id === at ? 'bg-accent-900/50' : ''}`}>
        <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer accent-accent-500" checked={v.done} onChange={(e) => toggleWatched(res.id, v, e.target.checked)}
          aria-label={`Watched: ${num ? `Lecture ${num}, ` : ''}${name}`} />
        <div className="min-w-0 flex-1">
          <Link to={linkTo(v)} onClick={(e) => openLecture(e, v)} className={`text-[13.5px] break-words hover:underline ${v.done ? 'text-zinc-500' : 'text-zinc-100'}`}>
            {num && <span className="num mr-2 text-[12px] text-zinc-500">Lect {num}</span>}{name}
          </Link>
          {own && editing ? (
            <Select aria-label={`Topic for ${num ? `lecture ${num}` : name}`} className="mt-1 h-7 w-full max-w-md py-0 text-[12.5px]"
              value={v.topicIds?.[0] ?? (v.unitId ? `unit:${v.unitId}` : '')}
              onChange={(e) => {
                const x = e.target.value
                if (!x) updateVideo(res.id, v.id, { topicIds: undefined, unitId: undefined })
                else if (x.startsWith('unit:')) updateVideo(res.id, v.id, { topicIds: undefined, unitId: x.slice(5) })
                else updateVideo(res.id, v.id, { topicIds: [x, ...(v.topicIds ?? []).filter((y) => y !== x && topics.get(y)?.unit === topics.get(x)?.unit)], unitId: topics.get(x)?.unit })
              }}>
              <option value="">Not under a syllabus topic</option>
              {units.map((u) => (
                <optgroup key={u.id} label={`${u.label}: ${u.title}`}>
                  <option value={`unit:${u.id}`}>{u.label} (whole unit)</option>
                  {u.topics.map((x) => <option key={x.id} value={x.id}>{topics.get(x.id)?.label}</option>)}
                </optgroup>
              ))}
            </Select>
          ) : (
            own && (v.topicIds?.length ?? 0) > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
                {v.topicIds!.filter((id) => topics.has(id)).map((id) => (
                  <Link key={id} to={`/topics/${id}`} className="text-zinc-400 hover:text-zinc-100 hover:underline">{topics.get(id)!.label}</Link>
                ))}
              </div>
            )
          )}
        </div>
        {v.paid && <PaidTag />}
        <span className="num shrink-0 pt-0.5 text-[12px] text-zinc-400">{lengthText(v.sec, v.approx)}</span>
      </li>
    )
  }

  return (
    <div className="space-y-3">
      <Link to="/classroom?view=playlists" className="inline-flex items-center gap-1 text-[13px] text-accent-300 hover:underline max-md:h-11"><ChevronLeft size={15} aria-hidden /> All playlists</Link>
      <div data-stage={`list:${res.id}`} className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="page-title">{res.title}</h1>
          <p className="num mt-1 text-[13px] text-zinc-400">
            {channel ? `${channel} · ` : ''}{done} of {videos.length} watched · {lengthText(left)} left{paid ? ` · ${paid} paid` : ''}
          </p>
          <ProgressBar value={videos.length ? (done / videos.length) * 100 : 0} className="mt-2 max-w-sm" label={`${res.title}: watched`} />
        </div>
        <Button onClick={() => setFiling(true)}>Use my files</Button>
        {next && <ButtonLink variant="primary" to={lectureLink(res.id, next.id)}><Play size={14} fill="currentColor" aria-hidden /> Resume</ButtonLink>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search lectures" placeholder="Search lectures" value={q} className="field h-9 w-full max-w-sm text-[13.5px]"
          onChange={(e) => setParams((p) => { if (e.target.value) p.set('q', e.target.value); else p.delete('q'); return p }, { replace: true })} />
        {own && (
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {res.url && <a href={res.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[12.5px] text-accent-400 hover:underline">Open the playlist on YouTube <ExternalLink size={12} aria-hidden /></a>}
            <Segmented label="Show lectures" value={view} onChange={setView} options={[{ value: 'unit', label: 'By unit' }, { value: 'order', label: 'In playlist order' }]} />
            <Button size="sm" variant={editing ? 'primary' : 'ghost'} onClick={() => setEditing((x) => !x)}>{editing ? 'Done changing topics' : 'Change topics'}</Button>
          </span>
        )}
      </div>
      {!shown.length ? (
        <p className="py-6 text-center text-[13.5px] text-zinc-500">No lecture matches “{q}”.</p>
      ) : (
        <ul className="card divide-y divide-zinc-800 overflow-hidden">
          {shown.map((g) => (
            <li key={g.id}>
              {g.title && (
                <h3 className="m-0">
                  <button type="button" aria-expanded={isOpen(g)} onClick={() => flip(g.id)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-white/[0.03] sm:items-center">
                    {isOpen(g) ? <ChevronDown size={14} className="mt-0.5 shrink-0 text-zinc-500 sm:mt-0" aria-hidden /> : <ChevronRight size={14} className="mt-0.5 shrink-0 text-zinc-500 sm:mt-0" aria-hidden />}
                    <span className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-center">
                      <span className="min-w-0 flex-1 text-[13.5px] text-zinc-100">{g.title}</span>
                      <span className="num text-[12px] text-zinc-500">
                        {g.videos.length} {g.videos.length === 1 ? 'lecture' : 'lectures'} · {lengthText(g.videos.reduce((n, v) => n + v.sec, 0))} · {g.videos.filter((v) => v.done).length}/{g.videos.length} watched
                        {g.videos.some((v) => v.paid) && <span className="text-[#d9b36a]"> · {g.videos.filter((v) => v.paid).length} paid</span>}
                      </span>
                    </span>
                  </button>
                </h3>
              )}
              {isOpen(g) && <ul className={`divide-y divide-zinc-800/60 ${g.title ? 'border-t border-zinc-800/60 bg-zinc-950/30' : ''}`}>{g.videos.map(row)}</ul>}
            </li>
          ))}
        </ul>
      )}
      <MyFilesDialog res={res} open={filing} onClose={() => setFiling(false)} />
    </div>
  )
}
