import { Navigate, useSearchParams } from 'react-router-dom'
import CourseFlow from '../courseplanner/CourseFlow'

/**
 * Course planner: the lecture-by-lecture timeline for the Engineering courses (the Web Dev track is switched off in CourseFlow.tsx), the day planner, exam dates and
 * "replan from today". Its data is the store's coursePlan slice (so backup, restore, reset and cloud sync include it), separate from
 * the study plans in the rest of CourseFlow.
 */
export function CoursePlanner() {
  const [params] = useSearchParams()
  if (params.get('tab') === 'analytics') return <Navigate to="/analytics" replace />
  return <CourseFlow openTab={params.get('tab') ?? undefined} />
}
