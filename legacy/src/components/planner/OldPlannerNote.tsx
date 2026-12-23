import { Link } from 'react-router-dom'

/** The planner from before the Course Planner. Kept so that plans made in it stay readable and editable. */
export function OldPlannerNote() {
  return (
    <p data-testid="old-planner-note" className="mb-3 rounded-md border border-zinc-700 px-3 py-2 text-[13px] text-zinc-300">
      This is the older planner. Its plans are separate from your courses and ticks.{' '}
      <Link to="/course-planner" className="font-medium text-zinc-100 underline underline-offset-2">
        Open the Course Planner
      </Link>
    </p>
  )
}
