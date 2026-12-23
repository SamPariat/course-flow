import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronRight, CirclePlay, Link2, ListTree, Repeat, Search } from 'lucide-react'
import type { Priority, TopicStatus } from '../types/models'
import { useAppData } from '../store/store'
import { useSubjects } from '../data/subjects'
import { buildIndex, statusOf, topicLabel, unitDisplay, topicName } from '../lib/derive'
import { isBookmarked } from '../store/actions'
import { norm } from '../lib/text'
import { useSearchBox } from '../lib/useSettled'
import { PRIORITY_LABEL } from '../lib/workload'
import { useSubjectNumbers } from '../courseplanner/useSubjectNumbers'
import { lectureLink } from '../components/classroom/shared'
import type { LectureRef } from '../lib/subjectNumbers'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState, PageHeader, Select } from '../components/ui/Primitives'
import { StatusToggle } from '../components/syllabus/SyllabusTree'
import { SectionTabs, SUBJECT_TABS } from '../components/layout/SectionTabs'

type Sort = 'syllabus' | 'priority'
type Entry = ReturnType<typeof buildIndex>['topics'][number]

/** The units left open, kept while the app is running so coming back from a topic keeps your place. */
let openMemory: Set<string> | null = null
const unitKey = (e: Entry) => `${e.subjectId}:${e.unit.id}`

/** Topic Explorer: every topic across subjects, filtered and sorted, with its lecture and whether it is done. */
export function AllTopics() {
  const data = useAppData()
  const subjects = useSubjects()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const subject = params.get('subject') ?? ''
  const status = (params.get('status') ?? '') as TopicStatus | ''
  const priority = (params.get('priority') ?? '') as Priority | ''
  const revision = params.get('revision') === '1'
  const bookmarked = params.get('bookmarked') === '1'
  const sort: Sort = params.get('sort') === 'priority' ? 'priority' : 'syllabus'
  const set = (k: string, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p }, { replace: true })

  const [search, setSearch] = useSearchBox(q, (v) => set('q', v))

  const idx = useMemo(() => buildIndex(data.syllabi), [data.syllabi])
  const numbersFor = useSubjectNumbers()
  // The topics the Course Planner knows the first lecture of.
  const lectureOf = useMemo(() => new Map<string, LectureRef>(numbersFor
    ? Object.keys(data.syllabi).flatMap((id) => numbersFor(id).units.flatMap((u) => Object.entries(u.topicLecture)))
    : []), [numbersFor, data.syllabi])
  const rows = useMemo(() => {
    const words = norm(q).split(' ').filter(Boolean)
    const out = idx.topics.filter((e) => {
      const meta = data.topicMeta[e.topic.id]
      if (subject && e.subjectId !== subject) return false
      if (status && statusOf(data.progress, e.topic.id) !== status) return false
      if (priority && (meta?.priority ?? 'normal') !== priority) return false
      if (revision && !data.progress[e.topic.id]?.revision) return false
      if (bookmarked && !isBookmarked(data.bookmarks, 'topic', e.topic.id)) return false
      if (words.length) {
        const hay = norm([e.topic.title, e.topic.number, e.topic.group, e.unit.title, meta?.description, ...e.topic.subtopics.map((s) => s.title)].filter(Boolean).join(' '))
        if (!words.every((w) => hay.includes(w))) return false
      }
      return true
    })
    const rank: Record<Priority, number> = { high: 0, normal: 1, low: 2 }
    if (sort === 'priority') out.sort((a, b) => rank[data.topicMeta[a.topic.id]?.priority ?? 'normal'] - rank[data.topicMeta[b.topic.id]?.priority ?? 'normal'])
    return out
  }, [idx, data.topicMeta, data.progress, data.bookmarks, q, subject, status, priority, revision, bookmarked, sort])

  const ticked = rows.filter((e) => statusOf(data.progress, e.topic.id) === 'completed').length

  // In syllabus order with nothing filtered, the list opens unit by unit; a search or filter lists matches directly.
  const grouped = sort === 'syllabus' && !q && !status && !priority && !revision && !bookmarked
  const units = new Map<string, Entry[]>()
  if (grouped) for (const e of rows) units.set(unitKey(e), [...(units.get(unitKey(e)) ?? []), e])
  const [openSet, setOpenSet] = useState<Set<string> | null>(openMemory)
  const firstUnfinished = rows.find((e) => statusOf(data.progress, e.topic.id) !== 'completed') ?? rows[0]
  const open = openSet ?? new Set(firstUnfinished ? [unitKey(firstUnfinished)] : [])
  const setOpen = (n: Set<string>) => { openMemory = n; setOpenSet(n) }
  const toggle = (k: string) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); setOpen(n) }
  const allOpen = grouped && [...units.keys()].every((k) => open.has(k))

  const topicRow = (e: Entry) => {
    const meta = data.topicMeta[e.topic.id]
    const lecture = lectureOf.get(e.topic.id)
    return (
      <tr key={e.topic.id} className="group/row">
        <td className="max-sm:flex-1! max-sm:basis-[calc(100%-7rem)]! sm:pl-8!">
          <div className="flex min-w-0 items-center gap-2">
            <Link to={`/topics/${e.topic.id}`} className="min-w-0 py-1.5 text-zinc-100 hover:underline sm:truncate">{topicLabel(e.topic)}</Link>
            {meta?.dependsOn?.length ? <Link2 size={12} className="shrink-0 text-zinc-500" aria-label="Has prerequisites" /> : null}
            {data.progress[e.topic.id]?.revision && <Repeat size={12} className="shrink-0 text-marigold-400" aria-label="Marked for revision" />}
          </div>
        </td>
        {!grouped && <td data-label="Unit" className="max-w-56 truncate text-zinc-500">{unitDisplay(e.unit)}</td>}
        <td className={meta?.priority && meta.priority !== 'normal' ? 'text-zinc-300' : 'max-sm:hidden'}>{meta?.priority && meta.priority !== 'normal' ? `${PRIORITY_LABEL[meta.priority]}` : ''}</td>
        <td data-label={lecture ? 'Lecture' : undefined} className={lecture ? '' : 'max-sm:hidden'}>
          {lecture ? (
            <Link to={lectureLink(lecture.resId, lecture.videoId)} aria-label={`Lecture for ${topicName(e.topic)}`} title="Play the first lecture on this topic" className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100 max-sm:h-11 max-sm:w-11">
              <CirclePlay size={15} />
            </Link>
          ) : null}
        </td>
        <td><StatusToggle topicId={e.topic.id} status={statusOf(data.progress, e.topic.id)} title={topicName(e.topic)} /></td>
      </tr>
    )
  }

  return (
    <div>
      <PageHeader title="Subjects" description="Every topic from your syllabi in one list: tick what you have done and set what matters most." />
      <SectionTabs label="Subjects" tabs={SUBJECT_TABS} />
      {idx.topics.length === 0 ? (
        <EmptyState icon={<ListTree size={22} />} title="No topics yet" action={<ButtonLink variant="primary" to="/subjects">Open Subjects</ButtonLink>}>
          Topics come from the syllabi you import or enter for your subjects.
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-zinc-500" />
              <input className="field h-8 pl-7" placeholder="Search topics, subtopics and descriptions" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search topics" />
            </div>
            <Select aria-label="Subject" value={subject} onChange={(e) => set('subject', e.target.value)} className="w-auto">
              <option value="">All subjects</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Select aria-label="Status" value={status} onChange={(e) => set('status', e.target.value)} className="w-auto">
              <option value="">Any status</option>
              <option value="not-started">Not started</option>
              <option value="in-progress">In progress</option>
              <option value="completed">Completed</option>
            </Select>
            <Select aria-label="Priority" value={priority} onChange={(e) => set('priority', e.target.value)} className="w-auto">
              <option value="">Any priority</option>
              {(['high', 'normal', 'low'] as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]} priority</option>)}
            </Select>
            <Select aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value === 'syllabus' ? '' : e.target.value)} className="w-auto">
              <option value="syllabus">Syllabus order</option>
              <option value="priority">Priority</option>
            </Select>
            <label className="flex h-8 items-center gap-1.5 rounded-md border border-zinc-700 px-2 text-[12.5px] text-zinc-300">
              <input type="checkbox" className="accent-accent-500" checked={revision} onChange={(e) => set('revision', e.target.checked ? '1' : '')} />
              <Repeat size={12} /> For revision
            </label>
            <label className="flex h-8 items-center gap-1.5 rounded-md border border-zinc-700 px-2 text-[12.5px] text-zinc-300">
              <input type="checkbox" className="accent-accent-500" checked={bookmarked} onChange={(e) => set('bookmarked', e.target.checked ? '1' : '')} />
              Bookmarked
            </label>
          </div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12.5px] text-zinc-500">
              <span className="num">{rows.length}</span> topics, <span className="num">{ticked}</span> done
            </p>
            {grouped && units.size > 0 && (
              <button type="button" className="h-8 rounded-md px-2 text-[12.5px] text-zinc-300 hover:bg-white/[0.07]" onClick={() => setOpen(allOpen ? new Set() : new Set(units.keys()))}>
                {allOpen ? 'Close all units' : 'Open all units'}
              </button>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="rounded-md border border-dashed border-zinc-700 px-3 py-4 text-[13px] text-zinc-500">No topics match these filters.</p>
          ) : (
            <div className="card relative overflow-x-auto">
              <table className="table-compact table-stack w-full sm:min-w-[560px]">
                <thead>
                  <tr>
                    <th>Topic</th>
                    {!grouped && <th>Unit</th>}
                    <th>Priority</th>
                    <th className="w-20">Lecture</th>
                    <th className="w-28"><span className="sr-only">Done</span></th>
                  </tr>
                </thead>
                <tbody>
                  {!grouped ? rows.map(topicRow) : [...units].map(([k, list]) => {
                    const first = list[0]
                    const isOpen = open.has(k)
                    const finished = list.filter((e) => statusOf(data.progress, e.topic.id) === 'completed').length
                    const subjectName = subjects.find((s) => s.id === first.subjectId)?.short ?? first.subjectId
                    return [
                      <tr key={k} className="bg-zinc-950/40">
                        <td colSpan={grouped ? 4 : 5} data-main>
                          <button type="button" data-unit-toggle aria-expanded={isOpen} onClick={() => toggle(k)} className="flex min-h-9 w-full items-center gap-2 text-left max-md:min-h-11">
                            {isOpen ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
                            <span className="min-w-0 flex-1 truncate font-medium text-zinc-100">{subjectName} · {unitDisplay(first.unit)}</span>
                            <span className="num shrink-0 text-[12px] text-zinc-400">{finished} of {list.length} done</span>
                          </button>
                        </td>
                      </tr>,
                      ...(isOpen ? list.map(topicRow) : []),
                    ]
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
