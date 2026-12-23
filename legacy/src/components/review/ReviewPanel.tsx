import { Link } from 'react-router-dom'
import { Repeat } from 'lucide-react'
import { useAppData } from '../../store/store'
import { reviewTopic, setRevisionFlag } from '../../store/actions'
import { dueReviews, questionReview, topicReview, TOPIC_ROUNDS } from '../../lib/review'
import { buildIndex, topicLabel, topicName } from '../../lib/derive'
import { subjectById } from '../../data/subjects'
import { fmtDay, todayKey } from '../../lib/dates'
import { plural } from '../../lib/text'
import { Button, ButtonLink } from '../ui/Button'

const SHOWN = 6

/** On Today: what has come due for review. Hidden until something is in review. */
export function ReviewPanel() {
  const data = useAppData()
  const today = todayKey()
  const due = dueReviews(data, today)
  if (!due.topics.length && !due.questions.length)
    return due.next ? (
      <p className="flex items-center gap-2 text-[13px] text-zinc-500">
        <Repeat size={14} aria-hidden /> Nothing to review today. Next review on {fmtDay(due.next)}.
      </p>
    ) : null
  const idx = buildIndex(data.syllabi)
  return (
    <section aria-labelledby="review-h" className="card card-pad border-marigold-400/40">
      <h2 id="review-h" className="section-title mb-3 flex items-center gap-2">
        <Repeat size={17} className="text-marigold-400" aria-hidden /> Due for review
      </h2>
      {due.questions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[14px] text-zinc-200">{plural(due.questions.length, 'question')} you missed earlier</p>
          <ButtonLink size="sm" variant="primary" to="/practice?review=1">
            Practise them
          </ButtonLink>
        </div>
      )}
      {due.topics.length > 0 && (
        <ul className={`divide-y divide-zinc-800 ${due.questions.length ? 'mt-3 border-t border-zinc-800' : ''}`}>
          {due.topics.slice(0, SHOWN).map(({ topicId }) => {
            const t = idx.byTopic.get(topicId)!
            return (
              <li key={topicId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link to={`/topics/${encodeURIComponent(topicId)}`} className="min-w-0 flex-1 text-[14px] text-zinc-200 hover:underline">
                  <span className="mr-2 text-[12px] text-zinc-500">{subjectById(t.subjectId)?.short}</span>
                  {topicLabel(t.topic)}
                </Link>
                <Button size="sm" onClick={() => reviewTopic(topicId)} aria-label={`I revised ${topicName(t.topic)}`}>
                  I revised it
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {due.topics.length > SHOWN && <p className="mt-1 text-[12.5px] text-zinc-500">and {due.topics.length - SHOWN} more topics</p>}
    </section>
  )
}

/** On a topic's page: put it into dated review, say you revised it, or take it out. */
export function TopicReviewControl({ topicId }: { topicId: string }) {
  const data = useAppData()
  const today = todayKey()
  const p = data.progress[topicId]
  const r = topicReview(p, today)
  if (!r)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button size="sm" icon={<Repeat size={14} />} onClick={() => setRevisionFlag(topicId, true)}>
          Add to review
        </Button>
        <span className="text-[12.5px] text-zinc-500">It will come back on the Dashboard on spaced dates.</span>
      </div>
    )
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-[13px] text-zinc-300">
        In review, round {(p?.revisions?.length ?? 0) + 1} of {TOPIC_ROUNDS} at most: {r.due <= today ? 'due today' : `next on ${fmtDay(r.due)}`}
      </span>
      {r.due <= today && (
        <Button size="sm" variant="primary" onClick={() => reviewTopic(topicId)}>
          I revised it
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => setRevisionFlag(topicId, false)}>
        Remove from review
      </Button>
    </div>
  )
}

/** On a question's page: when it comes back, if you missed it. */
export function QuestionNextReview({ questionId }: { questionId: string }) {
  const { attempts } = useAppData()
  const r = questionReview(attempts.filter((a) => a.questionId === questionId))
  if (!r) return null
  return (
    <>
      <dt className="text-zinc-500">Next review</dt>
      <dd>{r.due <= todayKey() ? 'Due today' : fmtDay(r.due)}</dd>
    </>
  )
}
