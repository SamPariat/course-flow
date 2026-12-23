/**
 * Each lecture's own YouTube video, found by `npm run videos` (scripts/video-ids.mjs) and kept in videoIds.json. A lecture
 * without one plays from its place in its playlist, as before.
 */
import type { Blocked } from '../lib/playerErrors'
import found from './videoIds.json'

export interface VideoIds {
  /** The day they were looked up. */
  checked: string
  /** Course → video ids by lecture, from 0; '' where none was found. */
  ids: Record<string, string[]>
  /** Video id → why YouTube does not play it on other sites. */
  blocked: Record<string, Blocked>
}

const all = found as VideoIds
export const videoId = (course: string, i: number): string | undefined => all.ids[course]?.[i] || undefined
export const blockedVideo = (id: string): Blocked | undefined => all.blocked[id]
