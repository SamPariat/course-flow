import { useEffect, useId, useState } from 'react'
import { CircleCheck, CircleX, Eye, RotateCcw } from 'lucide-react'
import type { AttemptResult, Question } from '../../types/models'
import { recordAttempt } from '../../store/actions'
import { autoGraded, checkNumerical, hasNumericAnswer } from '../../lib/questions'
import { Markdown } from '../ui/Markdown'
import { Button } from '../ui/Button'
import { AnswerCheck } from './AnswerCheck'
import { BookRefNote } from './BookRefNote'
import { BookTextEditor } from './BookText'

type Phase = 'answering' | 'checked' | 'self-assess' | 'revealed'

function Verdict({ ok }: { ok: boolean }) {
  return ok ? (
    <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
      <CircleCheck size={17} /> Correct
    </div>
  ) : (
    <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800 dark:bg-red-500/10 dark:text-red-300">
      <CircleX size={17} /> Not quite
    </div>
  )
}

/** Attempt a question: answer, submit, see the result and the solution. Solutions stay hidden until then. */
export function QuestionAttempt({
  q,
  mode,
  onResult,
  onJudged,
  footer,
}: {
  q: Question
  mode: 'bank' | 'practice'
  /** Called once per attempt with the recorded result, or 'skipped' when revealed without answering. */
  onResult?: (r: AttemptResult | 'skipped') => void
  /** You said how it went: practice and the book's page then move on. */
  onJudged?: (r: AttemptResult) => void
  footer?: (phase: Phase) => React.ReactNode
}) {
  const id = useId()
  const [choice, setChoice] = useState<number | undefined>()
  const [text, setText] = useState('')
  const [phase, setPhase] = useState<Phase>('answering')
  const [result, setResult] = useState<AttemptResult | undefined>()

  useEffect(() => {
    setChoice(undefined)
    setText('')
    setPhase('answering')
    setResult(undefined)
  }, [q.id])

  const auto = autoGraded(q)
  const book = q.type === 'book'
  const hasAnswer = !!(q.answer || q.solution)
  const canSubmit = q.type === 'mcq' ? choice !== undefined : q.type === 'numerical' && hasNumericAnswer(q) ? text.trim() !== '' : true

  const finish = (r: AttemptResult, response: string) => {
    recordAttempt({ questionId: q.id, response, result: r, mode })
    setResult(r)
    onResult?.(r)
  }

  const submit = () => {
    if (!canSubmit) return
    if (q.type === 'mcq' && auto) {
      finish(choice === q.correctOption ? 'correct' : 'incorrect', q.options?.[choice!] ?? '')
      setPhase('checked')
    } else if (q.type === 'numerical' && hasNumericAnswer(q)) {
      finish(checkNumerical(text, q.answer, q.tolerancePct) ? 'correct' : 'incorrect', text.trim())
      setPhase('checked')
    } else setPhase('self-assess')
  }

  // A question from your book with no answer kept here: you judge it at once.
  const bare = book && !hasAnswer
  const judge = (r: AttemptResult) => {
    finish(r, text.trim())
    setPhase('checked')
    onJudged?.(r)
  }

  const reset = () => {
    setChoice(undefined)
    setText('')
    setPhase('answering')
    setResult(undefined)
  }

  const showAnswer = phase !== 'answering'
  const locked = phase !== 'answering'

  return (
    <div>
      <Markdown text={q.statement} />
      {book && <BookRefNote id={q.id} />}
      {book && <BookTextEditor q={q} />}

      {q.type === 'mcq' && q.options && (
        <fieldset className="mt-4" disabled={locked}>
          <legend className="sr-only">Options</legend>
          <div className="space-y-2">
            {q.options.map((o, i) => {
              const isCorrect = showAnswer && i === q.correctOption
              const isWrongPick = showAnswer && i === choice && i !== q.correctOption
              return (
                <label
                  key={i}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                    isCorrect
                      ? 'border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/10'
                      : isWrongPick
                        ? 'border-red-300 bg-red-50 dark:border-red-500/40 dark:bg-red-500/10'
                        : choice === i
                          ? 'border-accent-400 bg-accent-50 dark:border-accent-500/50 dark:bg-accent-500/10'
                          : 'border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/40'
                  } ${locked ? 'cursor-default' : ''}`}
                >
                  <input type="radio" name={`${id}-opt`} className="mt-1 h-4 w-4 accent-accent-600" checked={choice === i} onChange={() => setChoice(i)} />
                  <span className="w-5 shrink-0 pt-px text-sm font-semibold text-zinc-500">{String.fromCharCode(65 + i)}</span>
                  <Markdown text={o} className="min-w-0 flex-1 [&>*]:my-0" />
                  {isCorrect && <span className="shrink-0 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">Correct answer</span>}
                  {isWrongPick && <span className="shrink-0 text-[12px] font-medium text-red-700 dark:text-red-300">Your answer</span>}
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      {q.type === 'numerical' && (
        <div className="mt-4 flex max-w-sm items-center gap-2">
          <label htmlFor={`${id}-num`} className="sr-only">
            Your answer
          </label>
          <input
            id={`${id}-num`}
            className="field"
            inputMode="decimal"
            placeholder="Your answer"
            value={text}
            disabled={locked}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
          {q.answerUnit && <span className="text-sm text-zinc-500">{q.answerUnit}</span>}
        </div>
      )}

      {q.type !== 'mcq' && q.type !== 'numerical' && (
        <div className="mt-4">
          <label htmlFor={`${id}-txt`} className="label">
            {book ? 'Your working (optional)' : `Your answer ${q.type === 'programming' ? '(code or outline)' : '(optional, for your own comparison)'}`}
          </label>
          <textarea
            id={`${id}-txt`}
            className={`field ${q.type === 'programming' ? 'font-mono text-[13.5px]' : ''}`}
            rows={q.type === 'long' || q.type === 'programming' ? 8 : 4}
            value={text}
            disabled={locked}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      )}

      {phase === 'answering' && bare && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => judge('correct')}>Got it</Button>
          <Button onClick={() => judge('incorrect')}>Missed it</Button>
          <span className="text-[12.5px] text-zinc-400">A miss comes back for review.</span>
        </div>
      )}
      {phase === 'answering' && !bare && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={submit} disabled={!canSubmit}>
            {auto ? 'Submit answer' : 'Submit and see answer'}
          </Button>
          {(!book || hasAnswer) && <Button
            variant="ghost"
            icon={<Eye size={15} />}
            onClick={() => {
              setPhase('revealed')
              onResult?.('skipped')
            }}
          >
            Reveal solution
          </Button>}
        </div>
      )}

      {phase === 'checked' && result && (
        <div className="mt-4">
          <Verdict ok={result === 'correct'} />
        </div>
      )}

      {showAnswer && (!book || hasAnswer) && (
        <div className="mt-4 space-y-3">
          {q.type === 'numerical' && q.answer && (
            <div className="rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div className="text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">Correct answer</div>
              <div className="mt-1 font-medium tabular-nums">
                {q.answer} {q.answerUnit}
                {!!q.tolerancePct && <span className="ml-2 text-[13px] font-normal text-zinc-500">(accepted within ±{q.tolerancePct}%)</span>}
              </div>
            </div>
          )}
          {q.type !== 'mcq' && q.type !== 'numerical' && (
            <div className="rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div className="text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">Model answer</div>
              {q.answer ? <Markdown text={q.answer} className="mt-1" /> : <p className="mt-1 text-sm text-zinc-500">No model answer was added to this question.</p>}
            </div>
          )}
          {q.solution && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/40">
              <div className="text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">Solution</div>
              <Markdown text={q.solution} className="mt-1" />
            </div>
          )}
          {!q.solution && <p className="text-[13px] text-zinc-500">No worked solution was added to this question.</p>}
        </div>
      )}

      {showAnswer && q.type !== 'mcq' && q.type !== 'numerical' && q.type !== 'programming' && text.trim() && (
        <div className="mt-3">
          <AnswerCheck q={q} answer={text} />
        </div>
      )}

      {phase === 'self-assess' && (
        <div className="mt-4 rounded-lg border border-accent-200 bg-accent-50/60 px-4 py-3 dark:border-accent-500/30 dark:bg-accent-500/10">
          <p className="text-sm font-medium">Compare with the answer above. How did you do?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => judge('correct')}
            >
              Got it
            </Button>
            <Button
              size="sm"
              onClick={() => judge('incorrect')}
            >
              Missed it
            </Button>
          </div>
        </div>
      )}

      {mode === 'bank' && (phase === 'checked' || phase === 'revealed') && (
        <div className="mt-4">
          <Button variant="ghost" icon={<RotateCcw size={15} />} onClick={reset}>
            Try again
          </Button>
        </div>
      )}
      {footer?.(phase)}
    </div>
  )
}
