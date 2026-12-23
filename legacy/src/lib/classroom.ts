/** What the Classroom opens next, and how a lecture's name is read. */
import type { LectureState, PlaylistVideo, Resource } from '../types/models'

/** "Lect 02 | Amplitude Modulation | Communication System | …" → number "02" and name "Amplitude Modulation". */
export function lectureName(title: string): { num?: string; name: string } {
  const parts = title.split('|').map((x) => x.trim()).filter(Boolean)
  const m = /^Lect(?:ure)?\.?\s*(\d+)$/i.exec(parts[0] ?? '')
  return m ? { num: m[1], name: parts[1] ?? title } : { name: title }
}

type Places = Record<string, LectureState>

const latest = (classroom: Places, resId?: string): LectureState[] =>
  Object.values(classroom).filter((l) => !resId || l.resourceId === resId).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))

/**
 * Where Resume goes in one course: the lecture you were last in while it is not ticked, else the next one after it
 * that is not ticked, else the first not ticked, else the first.
 */
export function resumeIn(res: Resource, classroom: Places): PlaylistVideo {
  const videos = res.videos ?? []
  const last = latest(classroom, res.id).map((l) => videos.findIndex((v) => v.id === l.videoId)).find((i) => i >= 0) ?? 0
  return videos.slice(last).find((v) => !v.done) ?? videos.find((v) => !v.done) ?? videos[0]
}

/** The lecture you played most recently (or the one after it, once ticked), across every course. */
export function continueAcross(lists: Resource[], classroom: Places): { res: Resource; video: PlaylistVideo } | undefined {
  for (const l of latest(classroom)) {
    const res = lists.find((r) => r.id === l.resourceId)
    if (res?.videos?.some((v) => v.id === l.videoId)) return { res, video: resumeIn(res, classroom) }
  }
  return undefined
}

/** The speeds offered under the video. Which of them work depends on where the lecture plays. */
export const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4]

/** One step up or down from `speed`, never past `max`, the fastest the player offers. */
export function speedStep(speed: number, dir: 1 | -1, max: number): number {
  const allowed = SPEEDS.filter((x) => x <= max)
  const at = allowed.indexOf(Math.min(speed, max))
  return allowed[Math.max(0, Math.min(allowed.length - 1, at + dir))] ?? 1
}

/** "9 min", "1 h 58 min"; a length that is only an average reads "about". */
export function lengthText(sec: number, approx?: boolean): string {
  if (!sec) return '–'
  const m = Math.max(1, Math.round(sec / 60))
  const text = m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
  return approx ? `about ${text}` : text
}

/** "29 min, 10 min at 3x": the length, and what it takes at this speed. */
export function atSpeed(sec: number, speed: number, approx?: boolean): string {
  return speed > 1 && sec ? `${lengthText(sec, approx)}, ${lengthText(sec / speed)} at ${speed}x` : lengthText(sec, approx)
}
