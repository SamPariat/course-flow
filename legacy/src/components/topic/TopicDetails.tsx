import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { History, Link2, Plus, X } from 'lucide-react'
import type { Difficulty, ID, Priority } from '../../types/models'
import { useAppData } from '../../store/store'
import { dependencyLoop, setTopicDetails, setTopicEstimate } from '../../store/actions'
import { buildIndex, topicLabel, type TopicEntry, topicName } from '../../lib/derive'
import { groupTotals, KIND_LABEL, originalTopicEstimate, PRIORITY_LABEL, topicEstimate, workItems } from '../../lib/workload'
import { fmtH, hmToMin, minToHM } from '../../lib/duration'
import { fmtDay, dateKeyOfIso } from '../../lib/dates'
import { Select } from '../ui/Primitives'
import { IconButton } from '../ui/Button'
import { useToast } from '../ui/Toast'

/** Description, reading estimate (with its history), priority, difficulty and prerequisites of one topic. */
export function TopicDetails({ e }: { e: TopicEntry }) {
  const data = useAppData()
  const toast = useToast()
  const t = e.topic
  const meta = data.topicMeta[t.id]
  const est = topicEstimate(meta, t)
  const [estText, setEstText] = useState(minToHM(est))
  const [desc, setDesc] = useState(meta?.description ?? '')
  const [showHistory, setShowHistory] = useState(false)
  useEffect(() => setEstText(minToHM(est)), [est])
  useEffect(() => setDesc(meta?.description ?? ''), [meta?.description, t.id])

  const idx = buildIndex(data.syllabi)
  const deps = (meta?.dependsOn ?? []).map((id) => idx.byTopic.get(id)).filter(Boolean) as TopicEntry[]
  const candidates = useMemo(
    () => idx.topics.filter((x) => x.topic.id !== t.id && !(meta?.dependsOn ?? []).includes(x.topic.id)),
    [idx, t.id, meta?.dependsOn],
  )
  const sameSubject = candidates.filter((x) => x.subjectId === e.subjectId)
  const otherSubjects = candidates.filter((x) => x.subjectId !== e.subjectId)
  const dependents = idx.topics.filter((x) => data.topicMeta[x.topic.id]?.dependsOn?.includes(t.id))

  const items = workItems(data).filter((i) => i.topicId === t.id)
  const byKind = groupTotals(items, 'kind')
  const all = items.reduce((n, i) => n + i.estimateMin, 0)
  const done = items.reduce((n, i) => n + i.doneMin, 0)

  const saveEstimate = () => {
    const v = hmToMin(estText)
    if (v === undefined) {
      toast('Enter the estimate as h:mm, e.g. 1:30', 'error')
      setEstText(minToHM(est))
      return
    }
    if (v !== est) {
      setTopicEstimate(t.id, v)
      toast(`Reading estimate set to ${fmtH(v)}`)
    }
  }
  const addDep = (id: ID) => {
    if (!id) return
    const next = [...(meta?.dependsOn ?? []), id]
    if (dependencyLoop(t.id, next)) return toast('That would make a loop: the other topic already depends on this one.', 'error')
    setTopicDetails(t.id, { dependsOn: next })
  }

  return (
    <section className="card" aria-label="Topic details">
      <div className="grid grid-cols-1 divide-y divide-zinc-800 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:divide-x md:divide-y-0">
        <div className="space-y-3 p-3">
          <div>
            <label className="label" htmlFor="topic-desc">Description</label>
            <textarea
              id="topic-desc"
              className="field min-h-[60px] resize-y"
              placeholder="What this topic covers, in your words"
              value={desc}
              onChange={(ev) => setDesc(ev.target.value)}
              onBlur={() => desc !== (meta?.description ?? '') && setTopicDetails(t.id, { description: desc })}
            />
          </div>
          <div>
            <div className="label flex items-center gap-1"><Link2 size={12} /> Study after</div>
            {deps.length > 0 ? (
              <ul className="mb-1.5 flex flex-wrap gap-1">
                {deps.map((d) => (
                  <li key={d.topic.id} className="flex h-6 items-center gap-1 rounded-sm border border-zinc-700 pr-0.5 pl-2 text-[12.5px]">
                    <Link to={`/topics/${d.topic.id}`} className="max-w-64 truncate text-zinc-200 hover:underline">{topicLabel(d.topic)}</Link>
                    <IconButton size="sm" label={`Remove ${topicName(d.topic)}`} onClick={() => setTopicDetails(t.id, { dependsOn: (meta?.dependsOn ?? []).filter((x) => x !== d.topic.id) })}>
                      <X size={12} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-1.5 text-[12.5px] text-zinc-500">No prerequisites. Plans can schedule it at any point.</p>
            )}
            <Select aria-label="Add a prerequisite topic" value="" onChange={(ev) => addDep(ev.target.value)} className="max-w-md">
              <option value="">Add a topic to study first…</option>
              {sameSubject.length > 0 && (
                <optgroup label="This subject">
                  {sameSubject.map((x) => <option key={x.topic.id} value={x.topic.id}>{topicLabel(x.topic)}</option>)}
                </optgroup>
              )}
              {otherSubjects.length > 0 && (
                <optgroup label="Other subjects">
                  {otherSubjects.map((x) => <option key={x.topic.id} value={x.topic.id}>{x.subjectId.toUpperCase()}: {topicLabel(x.topic)}</option>)}
                </optgroup>
              )}
            </Select>
            {dependents.length > 0 && (
              <p className="mt-1.5 text-[12px] text-zinc-500">
                Needed before: {dependents.map((d, i) => (
                  <span key={d.topic.id}>{i > 0 && ', '}<Link to={`/topics/${d.topic.id}`} className="text-zinc-400 hover:underline">{topicName(d.topic)}</Link></span>
                ))}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-3 p-3">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label" htmlFor="topic-est">Reading</label>
              <div className="flex items-center gap-1">
                <input
                  id="topic-est"
                  className="field num w-full"
                  value={estText}
                  onChange={(ev) => setEstText(ev.target.value)}
                  onBlur={saveEstimate}
                  onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()}
                  aria-describedby="topic-est-hint"
                />
                <IconButton size="sm" label="Estimate history" active={showHistory} onClick={() => setShowHistory((v) => !v)}>
                  <History size={13} />
                </IconButton>
              </div>
              <p id="topic-est-hint" className="hint mt-0.5">h:mm</p>
            </div>
            <div>
              <label className="label" htmlFor="topic-pri">Priority</label>
              <Select id="topic-pri" value={meta?.priority ?? 'normal'} onChange={(ev) => setTopicDetails(t.id, { priority: ev.target.value as Priority })}>
                {(['high', 'normal', 'low'] as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </Select>
            </div>
            <div>
              <label className="label" htmlFor="topic-diff">Difficulty</label>
              <Select id="topic-diff" value={meta?.difficulty ?? ''} onChange={(ev) => setTopicDetails(t.id, { difficulty: (ev.target.value || undefined) as Difficulty | undefined })}>
                <option value="">Not set</option>
                <option value="easy">Easy</option>
                <option value="moderate">Moderate</option>
                <option value="difficult">Difficult</option>
              </Select>
            </div>
          </div>
          {showHistory && (
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-2 text-[12.5px]">
              <div className="mb-1 text-zinc-500">Original {fmtH(originalTopicEstimate(meta, t))}; every change is kept.</div>
              <ol className="space-y-0.5">
                {(meta?.estimates ?? []).map((x, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="num w-12 shrink-0 text-zinc-200">{fmtH(x.min)}</span>
                    <span className="w-14 shrink-0 text-zinc-500">{fmtDay(dateKeyOfIso(x.at))}</span>
                    <span className="text-zinc-400">{x.why}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div>
            <div className="label">Workload for this topic</div>
            <table className="w-full text-[12.5px]">
              <tbody>
                {[...byKind.entries()].map(([k, v]) => (
                  <tr key={k} className="border-b border-zinc-800/70">
                    <td className="py-1 text-zinc-400">{KIND_LABEL[k as keyof typeof KIND_LABEL]}</td>
                    <td className="num py-1 text-right text-zinc-200">{fmtH(v.estimateMin)}</td>
                    <td className="num w-16 py-1 text-right text-zinc-500">{v.pct}%</td>
                  </tr>
                ))}
                <tr>
                  <td className="py-1 font-medium text-zinc-200">Total</td>
                  <td className="num py-1 text-right font-medium text-zinc-100">{fmtH(all)}</td>
                  <td className="num py-1 text-right text-zinc-500">{all ? Math.round((done / all) * 100) : 0}% done</td>
                </tr>
              </tbody>
            </table>
            <Link to={`/classroom?view=library&new=1&subject=${e.subjectId}&topic=${t.id}`} className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] text-accent-400 hover:underline">
              <Plus size={12} /> Add a lecture, playlist or practice
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
