import type { AppData, Attempt, ID, TopicProgress } from '../types/models'
import { addDays, toDateKey } from './dates'
import { buildIndex } from './derive'

/**
 * Dated review, worked out from what you have already recorded (nothing extra is stored):
 * a question you miss is due the next day, then 3, 7 and 16 days after each later day you get it right;
 * a topic you add to review is due at once, then on the same spacing after each time you say you revised it.
 */
const QUESTION_GAPS = [1, 3, 7, 16]
const TOPIC_GAPS = [1, 3, 7, 16]
/** Revising a topic this many times completes it. */
export const TOPIC_ROUNDS = TOPIC_GAPS.length + 1

export interface Review {
  /** Date key of the day it is due. */
  due: string
}

const dayOf = (iso: string) => toDateKey(new Date(iso))

/** For one question's attempts; null when it was never missed or has been answered right often enough since. */
export function questionReview(attempts: Attempt[]): Review | null {
  const real = attempts.filter((a) => a.mode === 'bank' || a.mode === 'practice').sort((a, b) => a.at.localeCompare(b.at))
  let miss = -1
  real.forEach((a, i) => {
    if (a.result === 'incorrect') miss = i
  })
  if (miss < 0) return null
  const missed = dayOf(real[miss].at)
  const good = [...new Set(real.slice(miss + 1).map((a) => dayOf(a.at)).filter((d) => d > missed))]
  if (good.length >= QUESTION_GAPS.length) return null
  return { due: addDays(good.length ? good[good.length - 1] : missed, QUESTION_GAPS[good.length]) }
}

export function topicReview(p: TopicProgress | undefined, today = toDateKey(new Date())): Review | null {
  if (!p?.revision) return null
  const n = p.revisions?.length ?? 0
  if (!n) return { due: today }
  return { due: addDays(dayOf(p.revisions![n - 1]), TOPIC_GAPS[Math.min(n, TOPIC_GAPS.length) - 1]) }
}

export interface DueReviews {
  topics: { topicId: ID; due: string }[]
  questions: ID[]
  /** The first day after today on which something (else) falls due. */
  next: string | null
}

export function dueReviews(data: Pick<AppData, 'attempts' | 'questions' | 'progress' | 'syllabi'>, today: string): DueReviews {
  const out: DueReviews = { topics: [], questions: [], next: null }
  const later = (d: string) => {
    if (!out.next || d < out.next) out.next = d
  }
  const byQuestion = new Map<ID, Attempt[]>()
  for (const a of data.attempts) {
    const list = byQuestion.get(a.questionId)
    if (list) list.push(a)
    else byQuestion.set(a.questionId, [a])
  }
  const exists = new Set(data.questions.map((q) => q.id))
  const due: { id: ID; due: string }[] = []
  for (const [id, list] of byQuestion) {
    const r = exists.has(id) ? questionReview(list) : null
    if (!r) continue
    if (r.due <= today) due.push({ id, due: r.due })
    else later(r.due)
  }
  out.questions = due.sort((a, b) => a.due.localeCompare(b.due)).map((x) => x.id)
  const idx = buildIndex(data.syllabi)
  for (const [topicId, p] of Object.entries(data.progress)) {
    const r = idx.byTopic.has(topicId) ? topicReview(p, today) : null
    if (!r) continue
    if (r.due <= today) out.topics.push({ topicId, due: r.due })
    else later(r.due)
  }
  out.topics.sort((a, b) => a.due.localeCompare(b.due))
  return out
}
