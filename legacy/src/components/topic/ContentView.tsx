import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, ExternalLink, Eye, EyeOff } from 'lucide-react'
import type { SolvedProblem, TopicContent } from '../../types/models'
import { useSlice } from '../../store/store'
import { buildIndex, topicLabel } from '../../lib/derive'
import { isHttpUrl } from '../../lib/text'
import { Markdown, Tex } from '../ui/Markdown'
import { Button } from '../ui/Button'

export function contentIsEmpty(c?: TopicContent): boolean {
  return !c || (!c.notes.trim() && !c.objectives.length && !c.definitions.length && !c.equations.length && !c.diagrams.length && !c.examples.length && !c.solved.length && !c.related.length)
}

function H({ children }: { children: string }) {
  return <h2 className="display mb-3 text-[19px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-50">{children}</h2>
}

function Solved({ p, n }: { p: SolvedProblem; n: number }) {
  const [show, setShow] = useState(false)
  return (
    <li className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="mb-1 text-[12px] font-semibold text-zinc-500">Problem {n}</div>
      <Markdown text={p.problem} />
      <Button size="sm" variant="ghost" className="mt-2 -ml-2" icon={show ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => setShow((v) => !v)} aria-expanded={show}>
        {show ? 'Hide solution' : 'Show solution'}
      </Button>
      {show && (
        <div className="mt-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <Markdown text={p.solution} />
        </div>
      )}
    </li>
  )
}

/** The owner's study material for a topic. Sections without content are not shown. */
export function ContentView({ c }: { c: TopicContent }) {
  const syllabi = useSlice('syllabi')
  const idx = buildIndex(syllabi)
  return (
    <div className="reading space-y-9">
      {c.objectives.length > 0 && (
        <section>
          <H>Learning objectives</H>
          <ul className="md list-disc space-y-1 pl-5">
            {c.objectives.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        </section>
      )}
      {c.notes.trim() && (
        <section>
          <H>Notes</H>
          <Markdown text={c.notes} />
        </section>
      )}
      {c.definitions.length > 0 && (
        <section>
          <H>Definitions</H>
          <dl className="space-y-3">
            {c.definitions.map((d) => (
              <div key={d.id} className="rounded-lg border-l-[3px] border-marker bg-white px-4 py-3 dark:bg-zinc-900">
                <dt className="font-semibold">{d.term}</dt>
                <dd className="mt-0.5">
                  <Markdown text={d.definition} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {c.equations.length > 0 && (
        <section>
          <H>Key equations</H>
          <ul className="space-y-3">
            {c.equations.map((eq) => (
              <li key={eq.id} className="rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <div className="overflow-x-auto py-1">
                  <Tex latex={eq.latex} display />
                </div>
                {eq.caption && <p className="mt-1 text-[13.5px] text-zinc-600 dark:text-zinc-400">{eq.caption}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {c.diagrams.length > 0 && (
        <section>
          <H>Diagrams</H>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {c.diagrams.map((d) => (
              <figure key={d.id} className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
                {d.src ? (
                  <img src={d.src} alt={d.caption} className="w-full bg-white object-contain" loading="lazy" />
                ) : (
                  <div className="flex h-24 items-center justify-center bg-zinc-50 text-[13px] text-zinc-500 dark:bg-zinc-900">No image saved</div>
                )}
                <figcaption className="px-3 py-2 text-[13px] text-zinc-600 dark:text-zinc-400">
                  {d.caption}
                  {d.url && isHttpUrl(d.url) && (
                    <a href={d.url} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-accent-600 hover:underline dark:text-accent-400">
                      Open <ExternalLink size={12} />
                    </a>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      {c.examples.length > 0 && (
        <section>
          <H>Examples</H>
          <ol className="space-y-4">
            {c.examples.map((x, i) => (
              <li key={x.id} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="mb-1 text-[12px] font-semibold text-zinc-500">{x.title || `Example ${i + 1}`}</div>
                <Markdown text={x.body} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {c.solved.length > 0 && (
        <section>
          <H>Solved problems</H>
          <ol className="space-y-4">
            {c.solved.map((p, i) => (
              <Solved key={p.id} p={p} n={i + 1} />
            ))}
          </ol>
        </section>
      )}
      {c.related.length > 0 && (
        <section>
          <H>Related topics</H>
          <ul className="space-y-1">
            {c.related.map((id) => {
              const e = idx.byTopic.get(id)
              if (!e) return null
              return (
                <li key={id}>
                  <Link to={`/topics/${encodeURIComponent(id)}`} className="inline-flex items-center gap-1 text-[15px] text-accent-700 hover:underline dark:text-accent-300">
                    <ChevronRight size={14} /> {topicLabel(e.topic)}
                    <span className="ml-1 text-[12.5px] text-zinc-500">{e.unit.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
