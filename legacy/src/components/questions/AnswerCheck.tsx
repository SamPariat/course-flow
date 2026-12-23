import { useMemo } from 'react'
import type { Question } from '../../types/models'
import { useSlice } from '../../store/store'
import { comparePoints } from '../../lib/keyterms'

/** After a written answer: the points of the model answer (or your topic notes) it may have left out. */
export function AnswerCheck({ q, answer }: { q: Question; answer: string }) {
  const note = useSlice('notes')[q.topicId ?? '']?.text
  const reference = q.answer || q.solution || note || ''
  const source = q.answer ? 'the model answer' : q.solution ? 'the solution' : 'your notes on this topic'
  const result = useMemo(() => comparePoints(reference, answer), [reference, answer])
  if (!result) return null
  return (
    <div data-testid="answer-check" className="rounded-lg border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
      <div className="font-semibold">
        {result.missing.length
          ? `${result.missing.length} of ${result.total} points from ${source} may be missing`
          : `Your answer uses the main words of every point in ${source}`}
      </div>
      {result.missing.length > 0 && (
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          {result.missing.map((m, i) => (
            <li key={i}>
              {m.text}
              <span className="block text-[13px] text-zinc-500 dark:text-zinc-400">Not in your answer: {m.words.join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[13px] text-zinc-500 dark:text-zinc-400">
        This compares words, not meaning, so check each point yourself. It is a prompt to look again, not a grade.
      </p>
    </div>
  )
}
