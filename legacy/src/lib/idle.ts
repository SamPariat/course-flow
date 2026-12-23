/**
 * When you were last here, so a timer left running overnight is not recorded as a night of study. Kept on this device.
 * A lecture that is playing counts as being here (the player says so).
 */
import { getState } from '../store/store'

const KEY = 'courseflow.lastActive'
const AWAY_MS = 3 * 3600_000
let away: { timer: string; since: number } | undefined

function last(): number {
  try { return Number(localStorage.getItem(KEY)) || 0 } catch { return 0 }
}

/** You did something. Returns true when that is the first thing in over three hours and a timer with no end ran on meanwhile. */
export function noteActivity(now = Date.now()): boolean {
  const was = last()
  const t = getState().timer
  const back = !!t?.runningSince && was > 0 && now - was > AWAY_MS && away?.timer !== t.id
  if (back) away = { timer: t!.id, since: Math.max(was, t!.runningSince!) }
  try { localStorage.setItem(KEY, String(now)) } catch { /* then a long absence is simply not noticed */ }
  return back
}

/** When you left the running timer, while that question is open. */
export function awaySince(): number | undefined {
  const t = getState().timer
  return t && away?.timer === t.id ? away.since : undefined
}

/** "I was studying": the whole time counts. */
export const wasHere = (): void => { away = undefined }
