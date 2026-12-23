/** Where Course Classroom opens: carry on where you left off, then every course and playlist as a card. */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Play, PlaySquare, Plus } from 'lucide-react'
import { Thumb } from '../ui/Thumb'
import { youTubeId } from '../../lib/embed'
import { lectureTitle } from '../../lib/planWords'
import type { PlaylistVideo, Resource, ResourceType } from '../../types/models'
import { useAppData } from '../../store/store'
import { useSubjects } from '../../data/subjects'
import { continueAcross, lectureName, resumeIn } from '../../lib/classroom'
import { fmtClock } from '../../lib/duration'
import { Button, ButtonLink } from '../ui/Button'
import { EmptyState, ProgressBar, Select } from '../ui/Primitives'
import { ResourceFormDialog } from '../resources/ResourceForm'
import { useMorph } from '../../lib/morph'
import { lectureLink, listLink } from './shared'
import { MyFilesDialog } from './MyFiles'
import { useMatchCount } from '../../lib/lectureFiles'

export function Playlists({ lists }: { lists: Resource[] }) {
  const data = useAppData()
  const subjects = useSubjects()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<{ open: boolean; initial?: Partial<Resource> }>({ open: false })
  const subject = params.get('subject') ?? ''
  const [files, setFiles] = useState<string | null>(null)
  const grow = useMorph()
  const filesFor = lists.find((r) => r.id === files)

  useEffect(() => {
    if (params.get('new') !== '1') return
    setForm({ open: true, initial: { subjectId: params.get('subject') ?? undefined, type: (params.get('type') as ResourceType | null) ?? 'playlist' } })
    const next = new URLSearchParams(params)
    next.delete('new')
    next.delete('type')
    setParams(next, { replace: true })
  }, [params, setParams])

  const sname = (id: string) => { const s = subjects.find((x) => x.id === id); return s?.short || s?.name || '' }
  const shown = lists.filter((r) => !r.sameAs && (!subject || r.subjectId === subject))
  const last = continueAcross(shown, data.classroom)
  const add = () => setForm({ open: true, initial: { subjectId: subject || undefined, type: 'playlist' } })
  const planned = !!data.coursePlan && !data.coursePlan.needsSetup

  return (
    <div className="mt-3 space-y-4">
      {last && (() => {
        const { res, video } = last
        const at = data.classroom[`${res.id}:${video.id}`]?.posSec
        return (
          <section aria-label="Continue" data-morph className="card flex flex-wrap items-end gap-x-7 gap-y-4 p-5 sm:p-6">
            <Tile yt={picture(res, video)} word={sname(res.subjectId)} className="w-full sm:w-64" />
            <div className="min-w-0 flex-1 basis-64">
              <p className="text-[13.5px] text-zinc-400">{at ? `You stopped at ${fmtClock(at)}` : 'Next lecture'}</p>
              <h2 className="mt-0.5 font-[family-name:var(--font-display)] text-[26px] leading-tight text-zinc-50 sm:text-[32px]">{lectureTitle(lectureName(video.title).name)}</h2>
              <p className="mt-1.5 text-[13.5px] text-zinc-300">{res.title}</p>
            </div>
            <ButtonLink variant="primary" to={lectureLink(res.id, video.id)} onClick={(e) => grow(e, lectureLink(res.id, video.id), `lecture:${res.id}:${video.id}`)}><Play size={14} fill="currentColor" aria-hidden /> {at ? 'Resume' : 'Start'}</ButtonLink>
          </section>
        )
      })()}

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 items-center gap-2 text-[13px] text-zinc-400">
          Subject
          <Select aria-label="Subject" className="min-w-0 sm:min-w-56" value={subject} onChange={(e) => setParams((p) => { p.set('view', 'playlists'); if (e.target.value) p.set('subject', e.target.value); else p.delete('subject'); return p }, { replace: true })}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </label>
        <Button className="ml-auto" size="sm" icon={<Plus size={14} />} onClick={add}>Add a playlist</Button>
      </div>

      {!planned && (
        <p className="rounded-xl border border-dashed border-zinc-700 px-4 py-3 text-[13px] text-zinc-400">
          These are all the site’s courses. <Link to="/course-planner" className="text-accent-300 hover:underline">Set up Course Planner</Link> to choose yours and get a plan for each day. Lectures you tick now are kept.
        </p>
      )}

      {shown.length === 0 ? (
        <EmptyState icon={<PlaySquare size={22} />} title={subject ? 'No lectures for this subject yet' : 'No lectures yet'}
          action={subject ? <Button variant="primary" onClick={add}>Add a playlist</Button> : <ButtonLink variant="primary" to="/course-planner">Choose your courses</ButtonLink>}>
          Add a YouTube playlist with its videos and their lengths; each lecture can then be placed under its syllabus topic.
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => <Card key={r.id} r={r} subject={sname(r.subjectId)} next={resumeIn(r, data.classroom)} begun={(r.videos ?? []).some((v) => v.done) || Object.values(data.classroom).some((l) => l.resourceId === r.id)} onFiles={() => setFiles(r.id)} />)}
        </div>
      )}
      {filesFor && <MyFilesDialog res={filesFor} open onClose={() => setFiles(null)} />}
      <ResourceFormDialog open={form.open} onClose={() => setForm({ open: false })} initial={form.initial} />
    </div>
  )
}

/** The lecture's own YouTube picture, or one from the same playlist; nothing for lectures on a paid site. */
function picture(r: Resource, video?: PlaylistVideo): string | undefined {
  return [video, ...(r.videos ?? [])].map((v) => (v && !v.paid ? youTubeId(v.url) : undefined)).find(Boolean)
}

/** A course's picture. Until it loads, or where there is none, the subject's name fills the place. */
function Tile({ yt, word, className = '' }: { yt?: string; word: string; className?: string }) {
  return (
    <span aria-hidden className={`relative flex aspect-video shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#0c0a09] font-[family-name:var(--font-display)] text-[34px] text-zinc-600 shadow-[inset_-1px_2px_8px_rgb(0_0_0/0.8)] ${className}`}>
      {word}
      {yt && <Thumb yt={yt} className="absolute inset-0 h-full w-full" />}
    </span>
  )
}

function Card({ r, subject, next: at, begun, onFiles }: { r: Resource; subject: string; next: PlaylistVideo; begun: boolean; onFiles: () => void }) {
  const next = at.id
  const mine = useMatchCount(r.id)
  const grow = useMorph()
  const videos = r.videos ?? []
  const done = videos.filter((v) => v.done).length
  const left = videos.reduce((n, v) => n + (v.done ? 0 : v.sec), 0)
  const paid = videos.filter((v) => v.paid).length
  const pct = videos.length ? Math.round((done / videos.length) * 100) : 0
  const teacher = r.id.startsWith('plan:') ? r.notes : r.notes?.replace(/^YouTube playlist by /, '').replace(/\.$/, '')
  return (
    <section data-testid="playlist-card" data-morph aria-labelledby={`pl-${r.id}`} className="card relative flex flex-col gap-2 p-4">
      <Tile yt={picture(r, at)} word={subject} className="mb-1 w-full" />
      <h2 id={`pl-${r.id}`} className="text-[15px] leading-snug font-medium text-zinc-100">
        <Link to={listLink(r.id)} onClick={(e) => grow(e, listLink(r.id), `list:${r.id}`)} className="after:absolute after:inset-0 after:rounded-[inherit]">{r.title}</Link>
      </h2>
      {teacher && <p className="truncate text-[12.5px] text-zinc-500">{teacher}</p>}
      <div className="mt-auto space-y-2 pt-1">
        <ProgressBar value={pct} label={`${r.title}: watched`} />
        <p className="num text-[12px] text-zinc-400">
          {done} of {videos.length} watched, {Math.round(left / 3600)} h left{paid > 0 && <span className="text-[#d9b36a]">, {paid} paid</span>}
          {mine > 0 && <span className="block text-sprout-300">{mine} {mine === 1 ? 'lecture plays' : 'lectures play'} from your files</span>}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onFiles} className="relative z-10 mr-auto">Use my files</Button>
          <ButtonLink size="sm" to={lectureLink(r.id, next)} onClick={(e) => grow(e, lectureLink(r.id, next), `lecture:${r.id}:${next}`)} className="relative z-10">{begun ? 'Resume' : 'Start'}</ButtonLink>
        </div>
      </div>
    </section>
  )
}
