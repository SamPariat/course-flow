/** Turning a subject's syllabus into something to share, and a shared one into a subject of your own. */
import type { SharedCourse } from '../../sync/group'
import { createSubject, importSyllabus } from '../../store/actions'
import { getState } from '../../store/store'
import { uid } from '../../lib/id'

/** Only the syllabus is shared: no progress, notes, material or questions. */
export function courseOf(subjectId: string): SharedCourse['payload'] | undefined {
  const s = getState()
  const subject = s.subjects.find((x) => x.id === subjectId)
  const units = s.syllabi[subjectId]?.units
  return subject && units?.length ? { name: subject.name, short: subject.short, units } : undefined
}

export function addCourse(course: SharedCourse['payload']): string {
  const id = createSubject(course.name, course.short)
  // New ids, so the copy's progress is separate from anything already here.
  const units = course.units.map((u) => ({ ...u, id: uid('u-'), topics: u.topics.map((t) => ({ ...t, id: uid('t-'), subtopics: t.subtopics.map((x) => ({ ...x, id: uid('s-') })) })) }))
  importSyllabus(id, units, { kind: 'json', label: 'Shared by the owner', importedAt: new Date().toISOString() })
  return id
}
