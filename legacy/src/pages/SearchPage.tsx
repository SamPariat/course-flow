import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useAppData } from '../store/store'
import { groupHits, HIT_LABEL, searchAll, type Hit, type HitKind } from '../lib/search'
import { useSearchBox } from '../lib/useSettled'
import { ShowMoreButton, useShowMore } from '../components/common/ShowMore'
import { plural } from '../lib/text'
import { EmptyState, PageHeader } from '../components/ui/Primitives'
import { usePlannerSearch } from '../courseplanner/usePlannerSearch'

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [text, setText] = useSearchBox(q, (v) => setParams(v ? { q: v } : {}, { replace: true }))
  const data = useAppData()
  const planner = usePlannerSearch()
  const hits = useMemo(() => searchAll(data, q, planner), [data, q, planner])
  const groups = useMemo(() => groupHits(hits), [hits])
  return (
    <div>
      <PageHeader title="Search" />
      <div className="relative mb-6 max-w-2xl">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400" />
        <input
          className="field h-11 pl-10 text-base"
          autoFocus
          placeholder="Search topics, questions, notes, lectures and homework"
          aria-label="Search"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {!q.trim() ? (
        <p className="text-sm text-zinc-500">Type to search your syllabus, study material, questions, resources and notes, and the Course Planner’s lectures, homework and sections.</p>
      ) : !hits.length ? (
        <EmptyState title={`Nothing matches “${q.trim()}”`}>Try fewer or different words.</EmptyState>
      ) : (
        <div className="space-y-6">
          <p className="text-[13px] text-zinc-500">{plural(hits.length, 'result')}</p>
          {groups.map((g) => (
            <ResultGroup key={g.kind} kind={g.kind} hits={g.hits} query={q} />
          ))}
        </div>
      )}
    </div>
  )
}

/** One kind of result. Thousands of questions can match, so each group opens a step at a time. */
function ResultGroup({ kind, hits, query }: { kind: HitKind; hits: Hit[]; query: string }) {
  const page = useShowMore(hits.length, query, 20)
  return (
    <section>
      <h2 className="section-title mb-2">
        {HIT_LABEL[kind]} ({hits.length})
      </h2>
      <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
        {hits.slice(0, page.shown).map((h) => (
          <li key={h.kind + h.key}>
            <Link to={h.to} className="flex items-start gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
              <span className="mt-2">
                </span>
              <span className="min-w-0">
                <span className="block text-[14.5px] font-medium leading-snug">{h.title}</span>
                {h.context && <span className="block text-[12.5px] text-zinc-500">{h.context}</span>}
                {h.snippet && <span className="mt-0.5 block text-[13px] text-zinc-600 dark:text-zinc-400">{h.snippet}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ShowMoreButton rest={page.rest} step={page.step} onClick={page.more} />
    </section>
  )
}
