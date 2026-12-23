/** Today's lectures as one list to play in order, across every course. */
import type { CfSummary, CfLecture } from '../courseplanner/useCourseSummary'

export const lectureId = (l: { resId: string; videoId: string }) => `${l.resId}:${l.videoId}`

/** Every lecture of today's blocks once, in the planner's order. */
export function todayQueue(cf: CfSummary | null | undefined): CfLecture[] {
  const seen = new Set<string>()
  return (cf?.todayItems ?? []).flatMap((x) => x.lectures ?? []).filter((l) => !seen.has(lectureId(l)) && !!seen.add(lectureId(l)))
}

/** The one to play now: the first not yet watched. */
export const firstLeft = (list: CfLecture[]): CfLecture | undefined => list.find((l) => !l.done)

/** What plays after this lecture: the next one left in the list, or one left before it. */
export function nextLeft(list: CfLecture[], current: string): CfLecture | undefined {
  const at = list.findIndex((l) => lectureId(l) === current)
  const left = (l: CfLecture) => !l.done && lectureId(l) !== current
  return list.slice(at + 1).find(left) ?? list.find(left)
}

export const playToday = (l: { resId: string; videoId: string }) => `/classroom?r=${encodeURIComponent(l.resId)}&v=${encodeURIComponent(l.videoId)}&day=today`
