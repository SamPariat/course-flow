import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import type { Attempt, Question } from '../../types/models'
import { useSlice } from '../../store/store'
import { setQuestionsDone } from '../../store/actions'
import { buildIndex, topicLabel } from '../../lib/derive'
import { DIFF_LABEL, DIFF_TONE, questionTitle, TYPE_LABEL } from '../../lib/questions'
import { Badge, SubjectTag } from '../ui/Primitives'

export function AttemptIcon({ last }: { last?: Attempt }) {
  if (!last || last.mode === 'unmark') return <span className="block w-4"><span className="sr-only">Not attempted</span></span>
  if (last.mode === 'mark' || last.result === 'correct') {
    const what = last.mode === 'mark' ? 'Marked done' : 'Last attempt correct'
    return <span title={what}><Check size={16} strokeWidth={2.5} className="text-ok" /><span className="sr-only">{what}</span></span>
  }
  return <span title="Last attempt incorrect"><X size={16} strokeWidth={2.5} className="text-bad" /><span className="sr-only">Last attempt incorrect</span></span>
}

export function QuestionBadges({ q, showSubject = true }: { q: Question; showSubject?: boolean }) {
  return (
    <>
      {showSubject && <SubjectTag id={q.subjectId} />}
      <Badge>{TYPE_LABEL[q.type]}</Badge>
      {q.difficulty && <Badge tone={DIFF_TONE[q.difficulty]}>{DIFF_LABEL[q.difficulty]}</Badge>}
      {q.marks !== undefined && <Badge>{q.marks} {q.marks === 1 ? 'mark' : 'marks'}</Badge>}
      {q.previousYear && <Badge tone="blue">Previous year{q.previousYear.year ? ` ${q.previousYear.year}` : ''}</Badge>}
    </>
  )
}

/** A question in a list: a tick box (done or not, one click either way), then the question, which opens it. */
export function QuestionRow({ q, last, showSubject = true, to }: { q: Question; last?: Attempt; showSubject?: boolean; to?: string }) {
  const syllabi = useSlice('syllabi')
  const t = q.topicId ? buildIndex(syllabi).byTopic.get(q.topicId) : undefined
  const done = !!last
  const title = questionTitle(q)
  return (
    <li className="flex items-start rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
      <label className="flex shrink-0 cursor-pointer items-center self-stretch py-2.5 pr-1 pl-3" title={done ? 'Done. Click to mark not done' : 'Click to mark done'}>
        <input type="checkbox" className="h-[18px] w-[18px] cursor-pointer accent-accent-500" checked={done} onChange={(e) => setQuestionsDone([q.id], e.target.checked)} aria-label={`Done: ${title}`} />
      </label>
      <Link to={to ?? `/questions/${encodeURIComponent(q.id)}`} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg py-2.5 pr-3 pl-2">
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 text-[14.5px] leading-snug ${done ? 'text-zinc-400' : 'text-zinc-900 dark:text-zinc-100'}`}>{title}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <QuestionBadges q={q} showSubject={showSubject} />
            {last && (last.mode === 'bank' || last.mode === 'practice') && (q.type !== 'book' || last.response) && (
              <span className={`text-[12px] ${last.result === 'correct' ? 'text-emerald-400' : 'text-red-400'}`}>{last.result === 'correct' ? 'Last answer correct' : 'Last answer incorrect'}</span>
            )}
            {t && <span className="truncate text-[12px] text-zinc-500 dark:text-zinc-400">{topicLabel(t.topic)}</span>}
          </span>
        </span>
      </Link>
    </li>
  )
}
