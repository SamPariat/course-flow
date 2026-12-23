import { TriangleAlert } from 'lucide-react'
import type { Unit } from '../../types/models'
import { plural } from '../../lib/text'

export function draftCounts(units: Unit[]) {
  let topics = 0
  let subtopics = 0
  let flagged = 0
  for (const u of units) {
    if (u.flags?.length) flagged++
    for (const t of u.topics) {
      topics++
      if (t.flags?.length) flagged++
      for (const s of t.subtopics) {
        subtopics++
        if (s.flags?.length) flagged++
      }
    }
  }
  return { units: units.length, topics, subtopics, flagged }
}

function Flags({ flags }: { flags?: string[] }) {
  if (!flags?.length) return null
  return (
    <div className="mt-1 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <TriangleAlert size={13} className="mt-0.5 shrink-0" />
      <span>{flags.join(' ')}</span>
    </div>
  )
}

/** Read-only view of an extracted syllabus, exactly as it would be imported. */
export function DraftPreview({ units, skipped = [], notes = [] }: { units: Unit[]; skipped?: { text: string; reason: string }[]; notes?: string[] }) {
  const c = draftCounts(units)
  return (
    <div>
      <p className="text-[13px] text-zinc-600 dark:text-zinc-400">
        {plural(c.units, 'unit')}, {plural(c.topics, 'topic')} and {plural(c.subtopics, 'subtopic')}.
        {c.flagged > 0 && <span className="text-amber-700 dark:text-amber-400"> {c.flagged} flagged for checking.</span>}
      </p>
      {notes.map((n, i) => (
        <p key={i} className="mt-2 rounded-md bg-zinc-100 px-2.5 py-1.5 text-[12.5px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          {n}
        </p>
      ))}
      <ol className="mt-3 space-y-3">
        {units.map((u) => {
          let lastGroup: string | undefined
          return (
            <li key={u.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="text-[13px] font-medium text-zinc-500">
                {u.label}
                {u.hours && <span className="ml-2 font-normal">({u.hours})</span>}
              </div>
              <div className="display font-semibold leading-snug">{u.title || <span className="font-normal text-zinc-500 italic">No title</span>}</div>
              <Flags flags={u.flags} />
              <ul className="mt-2 space-y-1">
                {u.topics.map((t) => {
                  const g = t.group && t.group !== lastGroup ? t.group : undefined
                  lastGroup = t.group
                  return (
                    <li key={t.id}>
                      {g && <div className="mt-2 mb-0.5 text-[12.5px] font-semibold text-zinc-600 dark:text-zinc-300">{g}</div>}
                      <div className="flex gap-2 text-sm leading-snug">
                        <span className="text-zinc-400">•</span>
                        <span className="min-w-0">
                          {t.number && <span className="mr-1.5 text-zinc-500 tabular-nums">{t.number}</span>}
                          {t.title}
                          {t.subtopics.length > 0 && (
                            <ul className="mt-0.5 ml-1 space-y-0.5 text-[13px] text-zinc-600 dark:text-zinc-400">
                              {t.subtopics.map((s) => (
                                <li key={s.id}>
                                  – {s.title}
                                  <Flags flags={s.flags} />
                                </li>
                              ))}
                            </ul>
                          )}
                          <Flags flags={t.flags} />
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ol>
      {skipped.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[13px] font-semibold">Not imported ({skipped.length})</h3>
          <ul className="mt-1.5 space-y-1">
            {skipped.map((s, i) => (
              <li key={i} className="rounded-md bg-zinc-50 px-2.5 py-1.5 text-[12.5px] dark:bg-zinc-900">
                <span className="text-zinc-800 dark:text-zinc-200">{s.text}</span>
                <span className="block text-zinc-500">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
