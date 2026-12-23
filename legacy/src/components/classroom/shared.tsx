/** Small pieces the Classroom screens share. */
import type { PlaylistVideo } from '../../types/models'
import { setVideoDone } from '../../store/actions'

/** A lecture from a planner course is ticked in the plan; one of your own in its playlist (which tells the plan itself). */
export function toggleWatched(resId: string, video: PlaylistVideo, done: boolean) {
  if (resId.startsWith('plan:')) void import('../../courseplanner/CourseFlow').then((m) => m.saveVideoWatched(resId, video, done))
  else setVideoDone(resId, video.id, done)
}

export const lectureLink = (resId: string, videoId: string) => `/classroom?r=${encodeURIComponent(resId)}&v=${encodeURIComponent(videoId)}`
export const listLink = (resId: string) => `/classroom?r=${encodeURIComponent(resId)}`

export function PaidTag() {
  return <span className="shrink-0 rounded-full border border-[#6a5a3a] bg-[#1c1710] px-2 py-px text-[11px] font-medium text-[#d9b36a]">Paid</span>
}
