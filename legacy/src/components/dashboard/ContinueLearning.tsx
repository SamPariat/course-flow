import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAppData } from '../../store/store'
import { useSubjects } from '../../data/subjects'
import { useSubjectNumbers } from '../../courseplanner/useSubjectNumbers'
import { timeAgo } from '../../lib/dates'
import { fmtClock } from '../../lib/duration'
import { useClassroomPlaylists } from '../../courseplanner/useClassroomPlaylists'
import { lectureName } from '../../lib/classroom'
import { useMorph } from '../../lib/morph'
import { ProgressBar } from '../ui/Primitives'
import { Panel, PanelLink } from './Panel'

interface Item { stage?: string; key: string; title: string; detail: string; to: string; mark: string; progress?: { pct: number; text: string } }

/** Where you left off: the lecture you were last in, and the latest things you studied, with how far along each is. */
export function ContinueLearning({ className = '' }: { className?: string }) {
  const data = useAppData()
  const subjects = useSubjects()
  const playlists = useClassroomPlaylists()
  const grow = useMorph()
  const numbersFor = useSubjectNumbers({ books: false })
  const sname = (id?: string) => { const s = subjects.find((x) => x.id === id); return s?.short || s?.name || '' }
  const subjectProgress = (id?: string) => {
    const n = id ? numbersFor?.(id) : undefined
    const pct = n?.hours ? Math.round((n.watched / n.hours) * 100) : 0
    return n?.hours ? { pct, text: `${pct}% of ${sname(id)} lectures watched` } : undefined
  }

  const items: Item[] = []
  const last = Object.values(data.classroom).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0]
  const res = last && playlists?.find((r) => r.id === last.resourceId)
  const vid = res?.videos?.find((v) => v.id === last!.videoId)
  if (last && res && vid) {
    const { num, name } = lectureName(vid.title)
    const total = res.videos!.length
    const watched = res.videos!.filter((v) => v.done).length
    items.push({
      key: 'lecture',
      stage: `lecture:${res.id}:${vid.id}`,
      title: num ? `Lect ${num} ${name}` : name,
      detail: `${sname(res.subjectId)} lecture${last.posSec ? `, at ${fmtClock(last.posSec)}` : ''}`,
      to: `/classroom?r=${encodeURIComponent(res.id)}&v=${encodeURIComponent(vid.id)}`,
      mark: sname(res.subjectId),
      progress: { pct: Math.round((watched / total) * 100), text: `${watched} of ${total} lectures watched` },
    })
  }
  const seen = new Set<string>()
  for (const s of [...data.sessions].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
    if (items.length >= 3) break
    const k = s.topicId ?? s.taskId ?? s.label ?? s.id
    if (seen.has(k) || !s.label) continue
    seen.add(k)
    // A lecture you played: its own row above, or a way back into it.
    const played = /^pl:[\d-]+:(.+):([^:]+)$/.exec(s.id)
    if (played && last && played[1] === last.resourceId && played[2] === last.videoId) continue
    items.push({
      key: s.id,
      title: s.label,
      detail: [sname(s.subjectId), `studied ${timeAgo(s.createdAt)}`].filter(Boolean).join(', '),
      to: played ? `/classroom?r=${encodeURIComponent(played[1])}&v=${encodeURIComponent(played[2])}` : s.topicId ? `/topics/${encodeURIComponent(s.topicId)}` : '/course-planner',
      mark: sname(s.subjectId),
      progress: subjectProgress(s.subjectId),
    })
  }
  const [first, ...rest] = items
  return (
    <Panel icon="monitor-play" id="l-cont" title="Continue learning" className={className} action={<PanelLink to="/classroom">Classroom</PanelLink>}>
      {!first ? <p className="text-[13px] text-zinc-500">What you study shows up here, so you can pick up where you left off.</p> : (
        <>
          <Link to={first.to} data-morph onClick={(e) => { if (first.stage) grow(e, first.to, first.stage) }} className="group flex items-center gap-4 rounded-lg border border-zinc-800 p-3 hover:border-zinc-600">
            <span aria-hidden className="hidden h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-raised font-[family-name:var(--font-display)] text-[22px] text-zinc-100 sm:flex">{first.mark.slice(0, 3) || <ArrowRight size={20} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-[family-name:var(--font-display)] text-[20px] leading-snug text-zinc-50">{first.title}</span>
              <span className="block truncate text-[12.5px] text-zinc-400">{first.detail}</span>
              {first.progress && (
                <span className="mt-2 block">
                  <ProgressBar value={first.progress.pct} label={first.progress.text} />
                  <span className="num mt-1 block text-[12px] text-zinc-500">{first.progress.text}</span>
                </span>
              )}
            </span>
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-600 text-zinc-100 group-hover:bg-accent-700"><ArrowRight size={16} /></span>
          </Link>
          {rest.length > 0 && (
            <ul className="mt-2">
              {rest.map((x) => (
                <li key={x.key}>
                  <Link to={x.to} className="flex min-h-9 min-w-0 items-center gap-2 rounded-md text-[13.5px] text-zinc-100 hover:bg-raised max-md:min-h-11">
                    <span className="min-w-0 truncate">{x.title}</span>
                    <span className="min-w-0 shrink-[2] truncate text-[12px] text-zinc-500">{x.detail}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  )
}
