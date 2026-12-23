import { useEffect, useMemo, useState } from 'react'
import { useAppData, useSlice } from '../store/store'
import { bookQuestionId, loadBookCatalog, type BookCatalog } from '../lib/bookQuestions'
import { todayKey } from '../lib/dates'
import { subjectNumbers, type PlannerCourse, type SubjectNumbers } from '../lib/subjectNumbers'
import type { SubjectId } from '../types/models'

/**
 * Real figures for any subject. The planner and the book index are loaded on demand, so this is `undefined` for a moment.
 * If either cannot be loaded, the figures that need it are left empty. `books: false` leaves the (large) question index out,
 * for places that show no question counts.
 */
export function useSubjectNumbers({ books = true }: { books?: boolean } = {}): ((subjectId: SubjectId) => SubjectNumbers) | undefined {
  const data = useAppData()
  const plan = useSlice('coursePlan')
  const [courses, setCourses] = useState<PlannerCourse[]>()
  const [catalog, setCatalog] = useState<BookCatalog | null>()

  useEffect(() => {
    let alive = true
    import('./CourseFlow')
      .then((m) => { if (alive) setCourses(m.savedPlannerCourses() as PlannerCourse[]) })
      .catch(() => { if (alive) setCourses([]) })
    return () => { alive = false }
  }, [plan])

  useEffect(() => {
    if (!books) { setCatalog(null); return }
    let alive = true
    loadBookCatalog()
      .then((c) => { if (alive) setCatalog(c) })
      .catch(() => { if (alive) setCatalog(null) })
    return () => { alive = false }
  }, [books])

  return useMemo(() => {
    if (!courses || catalog === undefined) return undefined
    const today = todayKey()
    return (subjectId: SubjectId) => subjectNumbers({
      subjectId,
      syllabus: data.syllabi[subjectId],
      courses,
      data,
      today,
      bookRows: (catalog?.subjects.find((s) => s.subjectId === subjectId)?.books ?? [])
        .flatMap((b) => b.questions.map((q) => ({ id: bookQuestionId(subjectId, b.key, q[0]), unit: q[5] }))),
    })
  }, [courses, catalog, data])
}
