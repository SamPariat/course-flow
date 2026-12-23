import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BookOpen, Bookmark, Plus, Search } from 'lucide-react'
import type { ItemStatus, Resource, ResourceType } from '../types/models'
import { useAppData } from '../store/store'
import { useSubjects } from '../data/subjects'
import { deleteResource } from '../store/actions'
import { buildIndex, statusOf, topicLabel, unitDisplay } from '../lib/derive'
import { lastAttemptByQuestion } from '../lib/questions'
import { norm } from '../lib/text'
import { fmtH } from '../lib/duration'
import { resourceMinutes } from '../lib/workload'
import { Button } from '../components/ui/Button'
import { EmptyState, Select, StatusIcon } from '../components/ui/Primitives'
import { ResourceItem } from '../components/resources/ResourceItem'
import { ResourceFormDialog } from '../components/resources/ResourceForm'
import { ITEM_STATUS_LABEL, RESOURCE_TYPE_LABEL, RESOURCE_TYPES } from '../components/resources/resourceMeta'
import { BookmarkButton } from '../components/common/BookmarkButton'
import { QuestionRow } from '../components/questions/QuestionRow'
import { useConfirm } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'

export type ResourcesTab = 'library' | 'bookmarks'

/** The resource library inside Course Classroom: books, notes and bookmarks (resources, topics and questions). */
export function Resources({ tab }: { tab: ResourcesTab }) {
  const data = useAppData()
  const subjects = useSubjects()
  const [params, setParams] = useSearchParams()
  const confirm = useConfirm()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [subject, setSubject] = useState(params.get('subject') ?? '')
  const [topic, setTopic] = useState('')
  const [type, setType] = useState<ResourceType | ''>('')
  const [status, setStatus] = useState<ItemStatus | ''>('')
  const [form, setForm] = useState<{ open: boolean; initial?: Partial<Resource> }>({ open: false })

  useEffect(() => {
    if (params.get('new') === '1') {
      setForm({ open: true, initial: { subjectId: params.get('subject') ?? undefined, topicId: params.get('topic') ?? undefined, type: (params.get('type') as ResourceType | null) ?? undefined } })
      const next = new URLSearchParams(params)
      next.delete('new')
      next.delete('topic')
      next.delete('type')
      setParams(next, { replace: true })
    }
  }, [params, setParams])

  const idx = buildIndex(data.syllabi)
  const topicsOfSubject = subject ? (idx.bySubject.get(subject) ?? []) : []
  const words = norm(q).split(' ').filter(Boolean)
  const list = useMemo(
    () =>
      data.resources
        .filter((r) => !subject || r.subjectId === subject)
        .filter((r) => !topic || r.topicId === topic)
        .filter((r) => !type || r.type === type)
        .filter((r) => !status || r.status === status)
        .filter((r) => {
          if (!words.length) return true
          const hay = norm([r.title, r.notes, r.chapter, r.fileRef, ...(r.videos ?? []).map((v) => v.title)].filter(Boolean).join(' '))
          return words.every((w) => hay.includes(w))
        }),
    [data.resources, subject, topic, type, status, words],
  )
  const total = list.reduce((n, r) => n + resourceMinutes(r), 0)
  const remove = async (r: Resource) => {
    if (await confirm({ title: 'Delete this resource?', message: <>{r.title}<br /><span className="text-zinc-500">Its unfinished scheduled sessions are removed from your plans; finished ones stay in your history.</span></>, confirmLabel: 'Delete', danger: true })) {
      deleteResource(r.id)
      toast('Resource deleted')
    }
  }

  const bm = data.bookmarks
  const bmResources = bm.filter((b) => b.kind === 'resource').map((b) => data.resources.find((r) => r.id === b.id)).filter(Boolean) as Resource[]
  const bmTopics = bm.filter((b) => b.kind === 'topic').map((b) => idx.byTopic.get(b.id)).filter(Boolean)
  const bmQuestions = bm.filter((b) => b.kind === 'question').map((b) => data.questions.find((x) => x.id === b.id)).filter(Boolean)
  const last = lastAttemptByQuestion(data.attempts)

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-[13px] text-zinc-500">Lectures, playlists, books, notes, question sets and revision activities you add yourself. Their durations count towards your workload.</p>
        <Button variant="primary" icon={<Plus size={14} />} onClick={() => setForm({ open: true, initial: { subjectId: subject || undefined } })}>Add resource</Button>
      </div>

      {tab === 'library' && (
        <div className="mt-3">
          {data.resources.length === 0 ? (
            <EmptyState
              icon={<BookOpen size={22} />}
              title="Your library is empty"
              action={<Button variant="primary" icon={<Plus size={14} />} onClick={() => setForm({ open: true })}>Add your first resource</Button>}
            >
              Add a lecture, a YouTube playlist with its videos, a book chapter, a PDF, a question set or a revision activity. Give it a duration and it becomes part of your workload.
            </EmptyState>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="relative min-w-48 flex-1">
                  <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-zinc-500" />
                  <input className="field h-8 pl-7" placeholder="Search resources and videos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search resources" />
                </div>
                <Select aria-label="Subject" value={subject} onChange={(e) => { setSubject(e.target.value); setTopic('') }} className="w-auto">
                  <option value="">All subjects</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
                <Select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)} disabled={!subject || !topicsOfSubject.length} className="w-auto max-w-64">
                  <option value="">All topics</option>
                  {topicsOfSubject.map((e) => <option key={e.topic.id} value={e.topic.id}>{topicLabel(e.topic)}</option>)}
                </Select>
                <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value as ResourceType | '')} className="w-auto">
                  <option value="">All types</option>
                  {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{RESOURCE_TYPE_LABEL[t]}</option>)}
                </Select>
                <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as ItemStatus | '')} className="w-auto">
                  <option value="">Any status</option>
                  {(Object.keys(ITEM_STATUS_LABEL) as ItemStatus[]).map((s) => <option key={s} value={s}>{ITEM_STATUS_LABEL[s]}</option>)}
                </Select>
              </div>
              <p className="mb-2 text-[12.5px] text-zinc-500">
                <span className="num">{list.length}</span> {list.length === 1 ? 'resource' : 'resources'}, <span className="num">{fmtH(total)}</span> of study time
              </p>
              {list.length === 0 ? (
                <p className="rounded-md border border-dashed border-zinc-700 px-3 py-4 text-[13px] text-zinc-500">Nothing matches these filters.</p>
              ) : (
                <div className="space-y-3">
                  {subjects.filter((s) => list.some((r) => r.subjectId === s.id)).map((s) => {
                    const rs = list.filter((r) => r.subjectId === s.id)
                    return (
                      <section key={s.id} className="card overflow-hidden">
                        <h2 className="flex h-8 items-center gap-2 border-b border-zinc-800 px-3 text-[12.5px] font-semibold text-zinc-200">
                          {s.name}
                          <span className="num ml-auto font-normal text-zinc-500">{rs.length} · {fmtH(rs.reduce((n, r) => n + resourceMinutes(r), 0))}</span>
                        </h2>
                        <ul className="divide-y divide-zinc-800">
                          {rs.map((r) => <ResourceItem key={r.id} r={r} showSubject={false} onEdit={() => setForm({ open: true, initial: r })} onDelete={() => remove(r)} />)}
                        </ul>
                      </section>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'bookmarks' && (
        <div className="mt-3 space-y-4">
          {bm.length === 0 && (
            <EmptyState icon={<Bookmark size={22} />} title="No bookmarks yet">
              Use the bookmark button on a resource, a topic or a question to keep it here.
            </EmptyState>
          )}
          {bmResources.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="flex h-8 items-center border-b border-zinc-800 px-3 text-[12.5px] font-semibold text-zinc-200">Resources</h2>
              <ul className="divide-y divide-zinc-800">
                {bmResources.map((r) => <ResourceItem key={r.id} r={r} onEdit={() => setForm({ open: true, initial: r })} onDelete={() => remove(r)} />)}
              </ul>
            </section>
          )}
          {bmTopics.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="flex h-8 items-center border-b border-zinc-800 px-3 text-[12.5px] font-semibold text-zinc-200">Topics</h2>
              <ul className="divide-y divide-zinc-800">
                {bmTopics.map((e) => (
                  <li key={e!.topic.id} className="row px-3">
                    <StatusIcon status={statusOf(data.progress, e!.topic.id)} size={14} />
                    <Link to={`/topics/${e!.topic.id}`} className="min-w-0 flex-1 truncate text-zinc-200 hover:underline">{topicLabel(e!.topic)}</Link>
                    <span className="hidden truncate text-[12px] text-zinc-500 sm:inline">{unitDisplay(e!.unit)}</span>
                    <BookmarkButton kind="topic" id={e!.topic.id} size="sm" />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {bmQuestions.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="flex h-8 items-center border-b border-zinc-800 px-3 text-[12.5px] font-semibold text-zinc-200">Questions</h2>
              <ul className="divide-y divide-zinc-800">
                {bmQuestions.map((x) => <QuestionRow key={x!.id} q={x!} last={last.get(x!.id)} />)}
              </ul>
            </section>
          )}
        </div>
      )}

      <ResourceFormDialog open={form.open} onClose={() => setForm({ open: false })} initial={form.initial} />
    </div>
  )
}
