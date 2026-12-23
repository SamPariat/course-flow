import { useMemo } from 'react'
import type { SubjectDef, SubjectId, SubjectView } from '../types/models'
import { getState, useSlice } from '../store/store'
import { SLOT_COUNT } from './builtinSubjects'

/**
 * Subjects are the owner's own: the five the app started with, plus any they create.
 * Only names and colours live here; units and topics come from the syllabi.
 * Colours are slots of a colour-blind-checked palette (--subj-0 to --subj-7 in index.css).
 */
export function subjectColor(slot: number): string {
  return `var(--subj-${((slot % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT})`
}

const view = (s: SubjectDef): SubjectView => ({ ...s, color: subjectColor(s.slot) })

let cacheSrc: SubjectDef[] | undefined
let cacheOut: SubjectView[] = []
function views(list: SubjectDef[]): SubjectView[] {
  if (list !== cacheSrc) {
    cacheSrc = list
    cacheOut = [...list].sort((a, b) => a.order - b.order).map(view)
  }
  return cacheOut
}

/** All subjects, in the owner's order. */
export function listSubjects(): SubjectView[] {
  return views(getState().subjects)
}

export function subjectById(id: string | undefined): SubjectView | undefined {
  if (!id) return undefined
  return listSubjects().find((s) => s.id === id)
}

export function isSubjectId(id: string | undefined): id is SubjectId {
  return !!id && getState().subjects.some((s) => s.id === id)
}

/** Subjects for rendering; re-renders when subjects change. */
export function useSubjects(): SubjectView[] {
  const list = useSlice('subjects')
  return useMemo(() => views(list), [list])
}

/** The lowest colour slot not in use (slots repeat after eight subjects; names always sit beside colours). */
export function nextSlot(list: SubjectDef[]): number {
  const used = new Set(list.map((s) => s.slot % SLOT_COUNT))
  for (let i = 0; i < SLOT_COUNT; i++) if (!used.has(i)) return i
  return list.length % SLOT_COUNT
}
