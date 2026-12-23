/** Marks, tests and assignments per subject. Kept with the settings, so they sync without a database change. */
import type { Assessment, AssessmentKind, ID, SubjectId } from '../types/models'
import { toDateKey, fromDateKey } from './dates'

export const KIND_LABEL: Record<AssessmentKind, string> = {
  assignment: 'Assignment', quiz: 'Quiz', midsem: 'Mid-sem', endsem: 'End-sem', lab: 'Lab', other: 'Other',
}
export const ASSESSMENT_KINDS = Object.keys(KIND_LABEL) as AssessmentKind[]

export type AssessmentInput = Omit<Assessment, 'id'> & { id?: ID }

/** What is wrong with an entry, or null when it can be saved. */
export function assessmentProblem(a: AssessmentInput): string | null {
  if (!a.title.trim()) return 'Give it a title.'
  if (a.title.trim().length > 120) return 'Keep the title under 120 characters.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date) || toDateKey(fromDateKey(a.date)) !== a.date) return 'Choose a date.'
  if (a.outOf !== undefined && !(a.outOf >= 1 && a.outOf <= 1000)) return '"Out of" must be between 1 and 1000.'
  if (a.marks !== undefined) {
    if (a.outOf === undefined) return 'Say what the marks are out of.'
    if (!(a.marks >= 0 && a.marks <= a.outOf)) return `Marks must be between 0 and ${a.outOf}.`
  }
  return null
}

type Store = Record<ID, Assessment> | undefined
const byDate = (a: Assessment, b: Assessment) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)

export const assessmentsFor = (all: Store, subjectId: SubjectId): Assessment[] =>
  Object.values(all ?? {}).filter((a) => a.subjectId === subjectId).sort(byDate)

/** Marks received so far, out of what that work was worth. Work not yet marked is left out. */
export function marksTotal(list: Assessment[]): { got: number; outOf: number } {
  const marked = list.filter((a) => a.marks !== undefined && a.outOf !== undefined)
  return { got: marked.reduce((n, a) => n + a.marks!, 0), outOf: marked.reduce((n, a) => n + a.outOf!, 0) }
}

/** Unfinished work: what is overdue first (it has the earliest dates), then what is ahead. */
export function comingUp(all: Store, today: string): (Assessment & { overdue: boolean })[] {
  return Object.values(all ?? {}).filter((a) => !a.done).sort(byDate).map((a) => ({ ...a, overdue: a.date < today }))
}
