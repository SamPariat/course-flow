import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
import { useAppData } from '../store/store'
import { subjectById } from '../data/subjects'
import { deleteQuestion, setQuestionsDone } from '../store/actions'
import { lastAttemptByQuestion } from '../lib/questions'
import { buildIndex, topicLabel } from '../lib/derive'
import { fmtDateTime } from '../lib/dates'
import { truncate } from '../lib/text'
import { Button } from '../components/ui/Button'
import { BookmarkButton } from '../components/common/BookmarkButton'
import { QuestionAttempt } from '../components/questions/QuestionAttempt'
import { QuestionBadges, AttemptIcon } from '../components/questions/QuestionRow'
import { QuestionFormDialog } from '../components/questions/QuestionForm'
import { BookCrumb, BookQuestionNav, useBookSequence } from '../components/questions/BookQuestionNav'
import { useConfirm } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { NotFound } from './NotFound'
import { QuestionNextReview } from '../components/review/ReviewPanel'

export function QuestionDetail() {
  const { questionId = '' } = useParams()
  const data = useAppData()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const q = data.questions.find((x) => x.id === questionId)
  const seq = useBookSequence(q, data.questions)
  const nextId = seq && seq.pos < seq.list.length - 1 ? seq.list[seq.pos + 1].id : undefined
  if (!q) return <NotFound what="question" />

  const s = subjectById(q.subjectId)
  const idx = buildIndex(data.syllabi)
  const t = q.topicId ? idx.byTopic.get(q.topicId) : undefined
  const unit = q.unitId ? idx.units.get(q.unitId)?.unit : t?.unit
  const attempts = data.attempts.filter((a) => a.questionId === q.id).sort((a, b) => b.at.localeCompare(a.at))
  const done = lastAttemptByQuestion(attempts).has(q.id)

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="sr-only">{truncate(q.statement, 80)}</h1>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px] text-zinc-500">
        <Link to="/questions" className="hover:underline">
          Question Bank
        </Link>
        <span aria-hidden>/</span>
        <Link to={`/questions?subject=${q.subjectId}`} className="hover:underline">
          {s?.short}
        </Link>
        {q.type === 'book' ? (
          <BookCrumb q={q} questions={data.questions} />
        ) : unit && (
          <>
            <span aria-hidden>/</span>
            <span>{unit.label}</span>
          </>
        )}
      </div>

      {q.type === 'book' && <BookQuestionNav q={q} questions={data.questions} />}

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <QuestionBadges q={q} />
        <div className="ml-auto flex items-center gap-0.5">
          <label className={`mr-1 flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-[13px] ${done ? 'border-accent-600 bg-accent-600/15 text-zinc-50' : 'border-zinc-700 text-zinc-300 hover:border-zinc-600'}`}>
            <input type="checkbox" className="h-4 w-4 cursor-pointer accent-accent-500" checked={done} onChange={(e) => { setQuestionsDone([q.id], e.target.checked); toast(e.target.checked ? 'Marked done' : 'Marked not done') }} />
            Done
          </label>
          <BookmarkButton kind="question" id={q.id} />
          <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={14} />}
            onClick={async () => {
              if (await confirm({ title: 'Delete this question?', message: `${truncate(q.statement, 120)} Its attempt history is deleted too.`, confirmLabel: 'Delete', danger: true })) {
                deleteQuestion(q.id)
                toast('Question deleted')
                navigate('/questions', { replace: true })
              }
            }}
          >
            Delete
          </Button>
        </div>
      </div>

      <section className="card card-pad sm:p-6">
        <QuestionAttempt key={q.id} q={q} mode="bank" onJudged={() => { if (nextId) navigate(`/questions/${encodeURIComponent(nextId)}`, { replace: true }); else if (q.type === 'book') toast('This is the last question in this book.', 'info') }} />
      </section>

      <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
        {t && (
          <>
            <dt className="text-zinc-500">Topic</dt>
            <dd>
              <Link to={`/topics/${encodeURIComponent(t.topic.id)}`} className="text-accent-700 hover:underline dark:text-accent-300">
                {topicLabel(t.topic)}
              </Link>
            </dd>
          </>
        )}
        <dt className="text-zinc-500">Source</dt>
        <dd>{q.source || <span className="text-zinc-400">Not recorded</span>}</dd>
        {q.previousYear && (
          <>
            <dt className="text-zinc-500">Previous year</dt>
            <dd>{[q.previousYear.exam, q.previousYear.year].filter(Boolean).join(', ') || 'Yes'}</dd>
          </>
        )}
        <QuestionNextReview questionId={q.id} />
        <dt className="text-zinc-500">Added</dt>
        <dd>{fmtDateTime(q.createdAt)}</dd>
      </dl>

      <section className="mt-8">
        <h2 className="section-title mb-2">History ({attempts.length})</h2>
        {attempts.length ? (
          <ul className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {attempts.slice(0, 30).map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                <span className="mt-0.5">
                  <AttemptIcon last={a} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{a.mode === 'mark' ? 'Marked done' : a.mode === 'unmark' ? 'Marked not done' : a.result === 'correct' ? (q.type === 'book' && !a.response ? 'Tried' : 'Correct') : 'Incorrect'}</span>
                  {a.response && <span className="ml-2 break-words text-zinc-500">“{truncate(a.response, 120)}”</span>}
                </span>
                <span className="shrink-0 text-[12px] text-zinc-500">
                  {fmtDateTime(a.at)}
                  {a.mode === 'practice' ? ', practice' : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">No attempts yet.</p>
        )}
      </section>

      <QuestionFormDialog open={editing} onClose={() => setEditing(false)} initial={q} />
    </div>
  )
}
