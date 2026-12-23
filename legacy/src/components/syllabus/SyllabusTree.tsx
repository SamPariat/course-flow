import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookmarkCheck, Check, ChevronRight, FileQuestionMark, FileText, Repeat, StickyNote, TriangleAlert } from 'lucide-react'
import type { ID, Syllabus, TopicStatus } from '../../types/models'
import { useAppData } from '../../store/store'
import { isBookmarked, setTopicStatus } from '../../store/actions'
import { statusOf, unitStats } from '../../lib/derive'
import { ProgressBar } from '../ui/Primitives'
import { Button } from '../ui/Button'

function hasContent(c: ReturnType<typeof useAppData>['content'][string] | undefined): boolean {
  return !!c && (!!c.notes.trim() || c.objectives.length + c.definitions.length + c.equations.length + c.diagrams.length + c.examples.length + c.solved.length > 0)
}

/**
 * Marks a topic done, in words. A done topic shows a green tick; one that is not shows nothing until you point at its row
 * (on a touch screen the words are always there).
 */
export function StatusToggle({ topicId, status, title }: { topicId: ID; status: TopicStatus; title: string }) {
  const done = status === 'completed'
  return (
    <button
      type="button"
      onClick={() => setTopicStatus(topicId, done ? 'not-started' : 'completed')}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12.5px] whitespace-nowrap transition-opacity hover:bg-white/[0.07] hover:text-zinc-50 focus-visible:opacity-100 max-sm:h-11 ${
        done ? 'font-medium text-ok' : status === 'in-progress' ? 'text-warn' : 'text-zinc-400 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100 max-sm:opacity-100'
      }`}
      aria-label={`${done ? 'Done' : status === 'in-progress' ? 'Started' : 'Mark done'}: ${title}`}
      title={done ? 'Done. Click to undo' : 'Mark this topic done'}
    >
      {done && <Check size={15} strokeWidth={2.5} aria-hidden />}
      {done ? 'Done' : status === 'in-progress' ? 'Started' : 'Mark done'}
    </button>
  )
}

export function SyllabusTree({ syllabus, focusUnit }: { syllabus: Syllabus; focusUnit?: ID }) {
  const data = useAppData()
  const units = syllabus.units
  const initial = useMemo(() => {
    if (units.length <= 3) return new Set(units.map((u) => u.id))
    const s = new Set<ID>()
    // Open the first unit that still has unfinished topics.
    const firstOpen = units.find((u) => u.topics.some((t) => statusOf(data.progress, t.id) !== 'completed')) ?? units[0]
    if (firstOpen) s.add(firstOpen.id)
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syllabus.subjectId])
  const [open, setOpen] = useState<Set<ID>>(initial)

  useEffect(() => {
    if (!focusUnit) return
    setOpen((o) => new Set(o).add(focusUnit))
    requestAnimationFrame(() => document.getElementById(`unit-${focusUnit}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }, [focusUnit])

  const qCount = useMemo(() => {
    const m = new Map<ID, number>()
    for (const q of data.questions) if (q.topicId) m.set(q.topicId, (m.get(q.topicId) ?? 0) + 1)
    return m
  }, [data.questions])

  const allOpen = units.every((u) => open.has(u.id))

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => setOpen(allOpen ? new Set() : new Set(units.map((u) => u.id)))}>
          {allOpen ? 'Collapse all' : 'Expand all'}
        </Button>
      </div>
      <div className="space-y-3">
        {units.map((u) => {
          const st = unitStats(u, data.progress)
          const isOpen = open.has(u.id)
          let lastGroup: string | undefined
          return (
            <section key={u.id} id={`unit-${u.id}`} className="card scroll-mt-20 overflow-hidden">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`unit-body-${u.id}`}
                  onClick={() =>
                    setOpen((o) => {
                      const n = new Set(o)
                      if (n.has(u.id)) n.delete(u.id)
                      else n.add(u.id)
                      return n
                    })
                  }
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-zinc-50 sm:px-5 dark:hover:bg-zinc-800/40"
                >
                  <ChevronRight size={16} className={`shrink-0 text-zinc-400 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                      {u.label}
                      {u.hours && <span className="ml-2 font-normal">({u.hours})</span>}
                    </span>
                    <span className="display block text-[17px] leading-snug font-semibold tracking-[-0.01em]">{u.title || <span className="font-normal text-zinc-500 italic">No unit title in the syllabus</span>}</span>
                  </span>
                  {!!u.flags?.length && (
                    <span title={u.flags.join('\n')} className="text-amber-500">
                      <TriangleAlert size={15} />
                      <span className="sr-only">Flagged: {u.flags.join('; ')}</span>
                    </span>
                  )}
                  <span className="hidden w-28 shrink-0 sm:block">
                    <span className="mb-1 block text-right text-[12px] tabular-nums text-zinc-500 dark:text-zinc-400">
                      {st.completed}/{st.topics}
                    </span>
                    <ProgressBar value={st.pct} label={`${u.label} completion`} />
                  </span>
                  <span className="text-[12px] tabular-nums text-zinc-500 sm:hidden">
                    {st.completed}/{st.topics}
                  </span>
                </button>
              </h3>
              {isOpen && (
                <div id={`unit-body-${u.id}`} className="border-t border-zinc-100 px-2 py-2 sm:px-3 dark:border-zinc-800">
                  {!u.topics.length && <p className="px-3 py-3 text-sm text-zinc-500">No topics in this unit.</p>}
                  <ul>
                    {u.topics.map((t) => {
                      const status = statusOf(data.progress, t.id)
                      const p = data.progress[t.id]
                      const showGroup = t.group && t.group !== lastGroup
                      lastGroup = t.group
                      const qn = qCount.get(t.id) ?? 0
                      return (
                        <li key={t.id}>
                          {showGroup && <div className="display px-3 pt-3 pb-1 text-[14px] font-semibold text-zinc-700 dark:text-zinc-200">{t.group}</div>}
                          <div className="group flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                            <StatusToggle topicId={t.id} status={status} title={t.title} />
                            <div className="min-w-0 flex-1 py-0.5">
                              <Link to={`/topics/${encodeURIComponent(t.id)}`} className="text-[14.5px] leading-snug text-zinc-900 hover:underline hover:underline-offset-2 dark:text-zinc-100">
                                {t.number && <span className="mr-1.5 text-zinc-500 tabular-nums">{t.number}</span>}
                                {t.title}
                              </Link>
                              {t.subtopics.length > 0 && (
                                <ul className="mt-1 flex flex-wrap gap-x-1 gap-y-0.5 text-[12.5px] text-zinc-500 dark:text-zinc-400">
                                  {t.subtopics.map((s, i) => (
                                    <li key={s.id}>
                                      {s.title}
                                      {i < t.subtopics.length - 1 && <span aria-hidden>,</span>}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 pt-1 text-zinc-400 dark:text-zinc-500">
                              {!!t.flags?.length && (
                                <span title={t.flags.join('\n')} className="text-amber-500">
                                  <TriangleAlert size={14} />
                                  <span className="sr-only">Flagged: {t.flags.join('; ')}</span>
                                </span>
                              )}
                              {p?.revision && (
                                <span title="Marked for revision" className="text-amber-600 dark:text-amber-400">
                                  <Repeat size={14} />
                                  <span className="sr-only">Marked for revision</span>
                                </span>
                              )}
                              {isBookmarked(data.bookmarks, 'topic', t.id) && (
                                <span title="Bookmarked">
                                  <BookmarkCheck size={14} />
                                  <span className="sr-only">Bookmarked</span>
                                </span>
                              )}
                              {data.notes[t.id] && (
                                <span title="Has your notes">
                                  <StickyNote size={14} />
                                  <span className="sr-only">Has your notes</span>
                                </span>
                              )}
                              {hasContent(data.content[t.id]) && (
                                <span title="Has study material">
                                  <FileText size={14} />
                                  <span className="sr-only">Has study material</span>
                                </span>
                              )}
                              {qn > 0 && (
                                <span title={`${qn} question${qn === 1 ? '' : 's'}`} className="flex items-center gap-0.5 text-[12px]">
                                  <FileQuestionMark size={14} />
                                  {qn}
                                </span>
                              )}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
