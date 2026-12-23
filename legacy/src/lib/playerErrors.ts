/** Why YouTube's player does not play a lecture, in words that say what to do next. */

/** Why a lecture is known not to play here, found by `npm run videos` (courseplanner/videoIds.json). */
export type Blocked = 'embed' | 'gone' | 'region'

export interface Trouble {
  /** What is wrong. */
  title: string
  /** What to do about it. */
  help: string
  /** Opening the player again can help. */
  retry: boolean
}

const NOT_HERE: Trouble = { title: 'The channel does not let this lecture play on other sites.', help: 'Watch it on YouTube, and your clock and notes carry on here. Or play your own file.', retry: false }
const GONE: Trouble = { title: 'YouTube no longer has this video, or it is private.', help: 'Look for it on YouTube, or play your own file.', retry: false }

/** The codes of YouTube's player (developers.google.com/youtube/iframe_api_reference, onError). */
export function playerTrouble(code: number): Trouble {
  // YouTube says 150 for a missing or private video too (seen on its real player, 23 Dec 2026), so this names both.
  if (code === 101 || code === 150) return { title: `YouTube will not play this video here (error ${code}).`, help: 'The channel may allow it only on YouTube, or the video is private or gone. Watch it there, and your clock and notes carry on here. Or play your own file.', retry: false }
  if (code === 100) return GONE
  if (code === 153) return { title: 'YouTube could not see which site is asking (error 153).', help: 'A privacy extension or browser setting is hiding this site’s address. Allow it for this site, then try again.', retry: true }
  if (code === 2) return { title: 'The link of this lecture is wrong (error 2).', help: 'Watch it on YouTube, or play your own file.', retry: false }
  if (code === 5) return { title: 'YouTube’s player failed in this browser (error 5).', help: 'Try again. If it goes on, update the browser or watch it on YouTube.', retry: true }
  return { title: `YouTube could not play this (error ${code}).`, help: 'Try again, or watch it on YouTube.', retry: true }
}

export const blockedTrouble = (why: Blocked): Trouble =>
  why === 'gone' ? GONE : why === 'region' ? { ...NOT_HERE, title: 'YouTube does not show this video in your country.', help: 'Play your own file for this lecture.' } : NOT_HERE

export const silentPlayer = (online: boolean): Trouble => online
  ? { title: 'YouTube’s player has not answered.', help: 'If it shows an error, that is the reason: error 153 means a privacy extension or browser setting hides this site’s address. An ad blocker or a college network can also stop it.', retry: true }
  : { title: 'You are offline, so YouTube cannot play.', help: 'Connect and try again, or play your own file.', retry: true }

/** The error in one of the player's messages, whichever way it is wrapped. */
export function errorCode(message: { event?: string; info?: unknown; data?: unknown } | undefined): number | undefined {
  if (message?.event !== 'onError') return undefined
  const n = Number(typeof message.info === 'object' && message.info ? (message.info as { errorCode?: unknown }).errorCode : (message.info ?? message.data))
  return Number.isInteger(n) ? n : undefined
}
