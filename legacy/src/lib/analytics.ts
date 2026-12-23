import type { ActivityEvent, ActivityType, Attempt, Difficulty, Question, StudySession } from '../types/models'
import { addDays, dateKeyOfIso, fmtDay, todayKey, weekStart } from './dates'
import { DIFF_LABEL, DIFFICULTIES, lastAttemptByQuestion } from './questions'

/** Everything here is computed from what the owner has actually done in the app. */

export interface Bucket {
  key: string
  label: string
  count: number
}

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  'topic-opened': 'Topics studied',
  'topic-completed': 'Topics completed',
  'topic-revised': 'Revisions',
  'question-attempted': 'Questions attempted',
  'task-completed': 'Planner tasks done',
  'note-saved': 'Notes written',
  'content-saved': 'Study material edited',
  'syllabus-imported': 'Syllabi imported',
  'session-recorded': 'Study sessions recorded',
}

/** Activity types that count as study (importing a syllabus does not). */
const STUDY: ActivityType[] = ['topic-opened', 'topic-completed', 'topic-revised', 'question-attempted', 'task-completed', 'note-saved', 'content-saved']

export function studyEvents(activity: ActivityEvent[]): ActivityEvent[] {
  return activity.filter((a) => STUDY.includes(a.type))
}

export function dailyActivity(activity: ActivityEvent[], days: number): Bucket[] {
  const end = todayKey()
  const start = addDays(end, -(days - 1))
  const counts = new Map<string, number>()
  for (const a of studyEvents(activity)) {
    const k = dateKeyOfIso(a.at)
    if (k >= start && k <= end) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return Array.from({ length: days }, (_, i) => {
    const k = addDays(start, i)
    return { key: k, label: fmtDay(k), count: counts.get(k) ?? 0 }
  })
}

export function weeklyActivity(activity: ActivityEvent[], weeks: number): Bucket[] {
  const last = weekStart(todayKey())
  const first = addDays(last, -7 * (weeks - 1))
  const counts = new Map<string, number>()
  for (const a of studyEvents(activity)) {
    const k = weekStart(dateKeyOfIso(a.at))
    if (k >= first && k <= last) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return Array.from({ length: weeks }, (_, i) => {
    const k = addDays(first, i * 7)
    return { key: k, label: fmtDay(k), count: counts.get(k) ?? 0 }
  })
}

/** The days with any study on them: recorded or ticked time, answered questions, topics worked on. */
export function studyDays(activity: ActivityEvent[], sessions: Pick<StudySession, 'date' | 'minutes'>[]): Set<string> {
  return new Set([...studyEvents(activity).map((a) => dateKeyOfIso(a.at)), ...sessions.filter((s) => s.minutes > 0).map((s) => s.date)])
}

/** Study days in a row, ending today (or yesterday, if nothing yet today). The one streak of the site. */
export function studyStreak(activity: ActivityEvent[], sessions: Pick<StudySession, 'date' | 'minutes'>[]): number {
  const days = studyDays(activity, sessions)
  let k = todayKey()
  if (!days.has(k)) k = addDays(k, -1)
  let n = 0
  while (days.has(k)) {
    n++
    k = addDays(k, -1)
  }
  return n
}

export function activityByType(activity: ActivityEvent[], sinceKey?: string): Record<ActivityType, number> {
  const out = Object.fromEntries(Object.keys(ACTIVITY_LABEL).map((k) => [k, 0])) as Record<ActivityType, number>
  for (const a of activity) if (!sinceKey || dateKeyOfIso(a.at) >= sinceKey) out[a.type]++
  return out
}

export interface QuestionStats {
  questions: number
  attempted: number
  attempts: number
  correct: number
  incorrect: number
  /** Share of attempts marked correct, 0–100; null when nothing has been attempted. */
  accuracy: number | null
}

export function questionStats(questions: Question[], attempts: Attempt[]): QuestionStats {
  const ids = new Set(questions.map((q) => q.id))
  const mine = attempts.filter((a) => ids.has(a.questionId) && (a.mode === 'bank' || a.mode === 'practice'))
  const correct = mine.filter((a) => a.result === 'correct').length
  const done = lastAttemptByQuestion(attempts.filter((a) => ids.has(a.questionId)))
  return {
    questions: questions.length,
    attempted: done.size,
    attempts: mine.length,
    correct,
    incorrect: mine.length - correct,
    accuracy: mine.length ? Math.round((correct / mine.length) * 100) : null,
  }
}

export function statsByDifficulty(questions: Question[], attempts: Attempt[]): (QuestionStats & { difficulty: Difficulty; label: string })[] {
  return DIFFICULTIES.map((d) => ({ difficulty: d, label: DIFF_LABEL[d], ...questionStats(questions.filter((q) => q.difficulty === d), attempts) }))
}
