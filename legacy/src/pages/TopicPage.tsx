import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, FilePlus2, PencilLine, TriangleAlert } from 'lucide-react'
import { useAppData } from '../store/store'
import { subjectById } from '../data/subjects'
import { receivedById } from '../data/receivedSyllabi'
import { buildIndex, neighbours, statusOf, topicLabel, unitDisplay, topicName, groupName } from '../lib/derive'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState, STATUS_LABEL } from '../components/ui/Primitives'
import { setTopicStatus } from '../store/actions'
import { ContentView, contentIsEmpty } from '../components/topic/ContentView'
import { NotFound } from './NotFound'
import { TopicReviewControl } from '../components/review/ReviewPanel'
import { NotesPanel } from '../components/topic/NotesPanel'
import { TopicWork } from '../components/topic/TopicWork'
import { sourceName } from '../lib/text'
import { TopicTime } from '../components/topic/TopicTime'

/** One topic of a syllabus: its place in the unit, its subtopics and any study material you wrote for it. */
export function TopicPage() {
  const { topicId = '' } = useParams()
  const [params] = useSearchParams()
  const data = useAppData()
  const idx = buildIndex(data.syllabi)
  const e = idx.byTopic.get(topicId)
  if (!e) return <NotFound what="topic" />

  const s = subjectById(e.subjectId)!
  const t = e.topic
  const content = data.content[t.id]
  const { prev, next } = neighbours(idx, t.id)
  const syl = data.syllabi[e.subjectId]
  const srcDoc = receivedById(t.source?.docId ?? syl?.source?.docId)

  return (
    <article>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13.5px] text-zinc-400">
        <Link to={`/subjects/${s.id}`} className="hover:underline">{s.short}</Link>
        <span aria-hidden>/</span>
        <Link to={`/subjects/${s.id}?unit=${encodeURIComponent(e.unit.id)}`} className="min-w-0 truncate hover:underline">{unitDisplay(e.unit)}</Link>
      </div>
      {t.group && !topicName(t).startsWith(`${groupName(t.group)}: `) && <div className="mb-1 text-[13px] font-medium text-zinc-500">{t.group}</div>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-[30px] leading-tight font-normal text-balance text-zinc-50">
          {t.number && <span className="num mr-2 text-zinc-500">{t.number}</span>}
          {topicName(t)}
        </h1>
        <ButtonLink size="sm" icon={<PencilLine size={14} />} to={`/topics/${encodeURIComponent(t.id)}/edit`}>
          {contentIsEmpty(content) ? 'Add material' : 'Edit material'}
        </ButtonLink>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="radiogroup" aria-label="Progress on this topic" className="inline-flex flex-wrap rounded-lg border border-zinc-700 p-0.5">
          {(['not-started', 'in-progress', 'completed'] as const).map((v) => (
            <label key={v} className="cursor-pointer">
              <input type="radio" name="topic-status" className="peer sr-only" checked={statusOf(data.progress, t.id) === v} onChange={() => setTopicStatus(t.id, v)} />
              <span className="flex h-8 items-center rounded-md px-3 text-[13px] text-zinc-300 peer-checked:bg-accent-600 peer-checked:font-medium peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-accent-300 hover:text-zinc-100">{STATUS_LABEL[v]}</span>
            </label>
          ))}
        </div>
        <TopicReviewControl topicId={t.id} />
        <TopicTime topic={t} />
      </div>
      {t.subtopics.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[12px] text-zinc-500">Subtopics in the syllabus</div>
          <ul className="flex flex-wrap gap-1">
            {t.subtopics.map((st) => (
              <li key={st.id} className="rounded-sm border border-zinc-700 px-1.5 py-0.5 text-[12.5px] text-zinc-300">{st.title}</li>
            ))}
          </ul>
        </div>
      )}

      <TopicWork topic={t} subjectId={e.subjectId} />

      <div className="mt-5"><NotesPanel key={t.id} topicId={t.id} focus={params.get('notes') === '1'} /></div>

      <div className="mt-6 min-w-0 border-t border-zinc-800 pt-5">
        {contentIsEmpty(content) ? (
          <EmptyState
            icon={<FilePlus2 size={20} />}
            title="No study material for this topic yet"
            action={<ButtonLink variant="primary" to={`/topics/${encodeURIComponent(t.id)}/edit`}>Add study material</ButtonLink>}
          >
            Add definitions, equations, diagrams, examples and solved problems for this topic.
          </EmptyState>
        ) : (
          <ContentView c={content!} />
        )}

        <details className="mt-6 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">Where this topic comes from</summary>
          <div className="mt-3 space-y-2 text-sm">
            <p className="text-zinc-500">
              {t.origin === 'manual' ? 'Added by you while editing the syllabus.' : `From ${sourceName(syl?.source?.label ?? srcDoc?.label ?? 'the imported syllabus')}, ${e.unit.label}.`}
            </p>
            {t.source?.text && <blockquote className="border-l-2 border-zinc-700 pl-3 text-zinc-300">{t.source.text}</blockquote>}
            {t.flags?.map((f, i) => (
              <p key={i} className="flex items-start gap-1.5 text-amber-300">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {f}
              </p>
            ))}
            <Link to={`/subjects/${e.subjectId}?tab=source`} className="inline-block text-accent-400 hover:underline">See the full syllabus text</Link>
          </div>
        </details>

        <nav aria-label="Previous and next topic" className="mt-8 grid grid-cols-1 gap-2 border-t border-zinc-800 pt-4 sm:grid-cols-2">
          {prev ? (
            <Link to={`/topics/${encodeURIComponent(prev.topic.id)}`} className="group rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 hover:border-zinc-700">
              <span className="flex items-center gap-1 text-[12px] text-zinc-500"><ArrowLeft size={13} /> Previous</span>
              <span className="mt-0.5 line-clamp-2 block text-sm font-medium">{topicLabel(prev.topic)}</span>
            </Link>
          ) : <span />}
          {next && (
            <Link to={`/topics/${encodeURIComponent(next.topic.id)}`} className="group rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-right hover:border-zinc-700">
              <span className="flex items-center justify-end gap-1 text-[12px] text-zinc-500">Next <ArrowRight size={13} /></span>
              <span className="mt-0.5 line-clamp-2 block text-sm font-medium">{topicLabel(next.topic)}</span>
            </Link>
          )}
        </nav>
      </div>
    </article>
  )
}
