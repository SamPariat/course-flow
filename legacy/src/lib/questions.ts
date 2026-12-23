import type { Attempt, Difficulty, Question, QuestionType } from '../types/models'
import { plainText, truncate } from './text'

export const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: 'MCQ',
  numerical: 'Numerical',
  conceptual: 'Conceptual',
  short: 'Short answer',
  long: 'Long answer',
  programming: 'Programming',
  book: 'Book question',
}
export const QUESTION_TYPES = Object.keys(TYPE_LABEL) as QuestionType[]

export const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', moderate: 'Moderate', difficult: 'Difficult' }
export const DIFFICULTIES = Object.keys(DIFF_LABEL) as Difficulty[]
export const DIFF_TONE: Record<Difficulty, 'green' | 'amber' | 'red'> = { easy: 'green', moderate: 'amber', difficult: 'red' }
/** Filter value for questions nobody has rated. */
export const UNRATED = 'unrated' as const
export const UNRATED_LABEL = 'Not rated'

export function questionTitle(q: Question, n = 160): string {
  return truncate(plainText(q.statement) || '(No statement)', n)
}

/** First number in a string: accepts 1,234.5 · −3 · 2.5e-3 · 4×10^3 is not parsed (write 4e3). */
export function parseNumber(s: string | undefined): number {
  if (!s) return NaN
  const m = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(s.replace(/[−–]/g, '-').replace(/(\d),(?=\d{3}\b)/g, '$1'))
  return m ? Number(m[0]) : NaN
}

export function hasNumericAnswer(q: Question): boolean {
  return q.type === 'numerical' && Number.isFinite(parseNumber(q.answer))
}

/** True when the app can mark the answer itself (MCQ with a key, numerical with a number). */
export function autoGraded(q: Question): boolean {
  return (q.type === 'mcq' && q.correctOption !== undefined && !!q.options?.length) || hasNumericAnswer(q)
}

export function checkNumerical(response: string, answer: string | undefined, tolerancePct = 0): boolean {
  const r = parseNumber(response)
  const a = parseNumber(answer)
  if (!Number.isFinite(r) || !Number.isFinite(a)) return false
  const tol = Math.max(tolerancePct, 0) / 100
  if (a === 0) return Math.abs(r) <= (tol || 1e-12)
  return Math.abs(r - a) <= Math.abs(a) * Math.max(tol, 1e-9)
}

/**
 * The latest entry for each question that is done: answered, tried or ticked. A question whose latest entry is a
 * cleared tick ('unmark') is left out, so it counts as not done again.
 */
export function lastAttemptByQuestion(attempts: Attempt[]): Map<string, Attempt> {
  const m = new Map<string, Attempt>()
  for (const a of attempts) {
    const cur = m.get(a.questionId)
    if (!cur || a.at >= cur.at) m.set(a.questionId, a)
  }
  for (const [id, a] of m) if (a.mode === 'unmark') m.delete(id)
  return m
}

/** Answers only (not ticks): what accuracy and right/wrong counts are made of. */
export const isAnswer = (a: Attempt) => a.mode === 'bank' || a.mode === 'practice'
