import type { AttemptResult, ID, MockRecord, Question, SubjectId } from '../types/models'
import { storage } from '../store/store'
import { bookParts, parseBookQuestionId } from './bookQuestions'
import { autoGraded, checkNumerical } from './questions'

/** A timed test in progress. Kept on this device so a reload does not lose it; the clock runs from `startedAt`. */
export interface MockRun {
  id: ID
  subjectId: SubjectId
  ids: ID[]
  minutes: number
  startedAt: number
  /** What you wrote: the option index for MCQ, otherwise the text. */
  answers: Record<ID, string>
  /** Your own marks for questions the app cannot mark. */
  self: Record<ID, AttemptResult>
  submittedAt: number | null
}

export const MOCK_KEY = 'mockRun'
/** Below this share of marks a unit counts as weak. */
const WEAK = 0.6

export function saveRun(run: MockRun | null): void {
  try {
    if (run) storage.save(MOCK_KEY, run)
    else storage.remove(MOCK_KEY)
  } catch {
    // Storage full or blocked: the test still runs, it just will not survive a reload.
  }
}

export function loadRun(): MockRun | null {
  const r = storage.load<MockRun>(MOCK_KEY)
  return r && Array.isArray(r.ids) && typeof r.startedAt === 'number' && r.answers && r.self ? r : null
}

export function secondsLeft(run: MockRun, now: number): number {
  return Math.max(0, Math.round((run.startedAt + run.minutes * 60000 - now) / 1000))
}

/** A subject's questions that can be read on this device (a book question needs your text or the linked PDF). */
export function mockPool(questions: Question[], subjectId: SubjectId, linked: ReadonlySet<string>): Question[] {
  return questions.filter((q) => {
    if (q.subjectId !== subjectId) return false
    if (q.type !== 'book') return true
    if (bookParts(q.statement).text) return true
    const p = parseBookQuestionId(q.id)
    return !!p && linked.has(`${p.subjectId}-${p.bookKey}`)
  })
}

export interface Marked {
  q: Question
  answer: string
  result: AttemptResult | 'unanswered' | 'unmarked'
}

export function gradeMock(run: MockRun, questions: Question[]): Marked[] {
  const byId = new Map(questions.map((q) => [q.id, q]))
  return run.ids.flatMap((id): Marked[] => {
    const q = byId.get(id)
    if (!q) return []
    const answer = (run.answers[id] ?? '').trim()
    let result: Marked['result']
    if (answer && autoGraded(q)) result = (q.type === 'mcq' ? Number(answer) === q.correctOption : checkNumerical(answer, q.answer, q.tolerancePct)) ? 'correct' : 'incorrect'
    // Worked on paper and marked by hand counts as answered too.
    else if (!autoGraded(q) && run.self[id]) result = run.self[id]
    else result = answer ? 'unmarked' : 'unanswered'
    return [{ q, answer, result }]
  })
}

export function mockRecord(run: MockRun, questions: Question[]): MockRecord {
  const marked = gradeMock(run, questions)
  const units: MockRecord['units'] = {}
  for (const { q, result } of marked) {
    if (!q.unitId) continue
    const u = (units[q.unitId] ??= [0, 0])
    u[1]++
    if (result === 'correct') u[0]++
  }
  return {
    id: run.id,
    subjectId: run.subjectId,
    at: new Date(run.submittedAt ?? run.startedAt).toISOString(),
    minutes: run.minutes,
    tookSec: Math.min(run.minutes * 60, Math.max(0, Math.round(((run.submittedAt ?? run.startedAt) - run.startedAt) / 1000))),
    total: marked.length,
    correct: marked.filter((m) => m.result === 'correct').length,
    units,
  }
}

export function weakUnits(r: MockRecord): { unitId: ID; correct: number; total: number }[] {
  return Object.entries(r.units)
    .map(([unitId, [correct, total]]) => ({ unitId, correct, total }))
    .filter((u) => u.correct / u.total < WEAK)
    .sort((a, b) => a.correct / a.total - b.correct / b.total)
}
