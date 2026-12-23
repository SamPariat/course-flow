import type { AttemptResult, ID } from '../types/models'
import { storage } from '../store/store'

/**
 * The practice session in progress, kept on this device only (not synced, not part of a backup) so a reload or
 * a closed tab does not lose your place. Attempts themselves are recorded as you make them.
 */
export interface PracticeSession {
  ids: ID[]
  i: number
  results: Record<ID, AttemptResult | 'skipped'>
  done: boolean
}

export const PRACTICE_KEY = 'practice'

export function savePractice(s: PracticeSession | null): void {
  try {
    if (s && !s.done) storage.save(PRACTICE_KEY, s)
    else storage.remove(PRACTICE_KEY)
  } catch {
    // Storage full or blocked: the session still works, it just will not survive a reload.
  }
}

/** The session to offer again, without questions that no longer exist; null when there is nothing left to do. */
export function loadPractice(exists: ReadonlySet<ID>): PracticeSession | null {
  const s = storage.load<PracticeSession>(PRACTICE_KEY)
  if (!s || !Array.isArray(s.ids) || typeof s.i !== 'number' || !s.results || s.done) return null
  const ids = s.ids.filter((id) => exists.has(id))
  let i = s.ids.slice(0, s.i).filter((id) => exists.has(id)).length
  // Answered but not yet moved on: go to the next one, so it is not recorded twice.
  while (i < ids.length && s.results[ids[i]]) i++
  return i < ids.length ? { ids, i, results: s.results, done: false } : null
}
