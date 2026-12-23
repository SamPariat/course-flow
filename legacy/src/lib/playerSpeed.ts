/**
 * How fast an embedded YouTube lecture really runs, and the few words exchanged with the CourseFlow Speed extension
 * (extension/ in the source), which can take it past YouTube's own 2x.
 */
export const EXTENSION_CHANNEL = 'courseflow-speed'
/** The fastest speed offered. */
export const FASTEST = 4

/** The version in extension/manifest.json (a test keeps the two the same). */
export const EXTENSION_VERSION = '1.1'

export interface ExtensionState {
  /** The video's speed now, or null while there is no video. */
  is: number | null
  /** An advert is playing: it is left at normal speed. */
  ad: boolean
  /** YouTube keeps putting its own speed back, so the extension has stopped trying for a moment. */
  stuck: boolean
  version: string
  /** It is there, but does nothing here: this address is not on its list, or it is switched off. */
  refused?: 'site' | 'off'
}

/** An extension added before this version of CourseFlow. */
export function oldExtension(version: string): boolean {
  const n = (v: string) => v.split('.').map((x) => Number(x) || 0)
  const [a, b] = [n(version), n(EXTENSION_VERSION)]
  return (a[0] - b[0] || (a[1] ?? 0) - (b[1] ?? 0)) < 0
}

/** Asks for a speed above YouTube's own, or (null) to leave the speed to YouTube. Also how the page asks whether it is there. */
export const toExtension = (want: number | null): string => JSON.stringify({ channel: EXTENSION_CHANNEL, want })

/** Extensions of this kind go into Chrome, Edge and their relatives, on a computer. */
export const takesExtension = (agent: string): boolean => /Chrome\//.test(agent) && !/Mobile|Android/.test(agent)

/** The extension's list of sites (extension/sites.js) with one more address at its head. */
export function withSite(source: string, origin: string): string {
  const list = /^const DEFAULT_SITES = \[(.*)\]$/m
  if (!list.test(source)) throw new Error('The list of sites was not found')
  return source.replace(list, (_, others: string) => `const DEFAULT_SITES = [${[...new Set([`'${new URL(origin).origin}'`, ...others.split(', ')])].join(', ')}]`)
}

export function fromExtension(data: unknown): ExtensionState | undefined {
  if (typeof data !== 'string' || !data.includes(EXTENSION_CHANNEL)) return undefined
  try {
    const d = JSON.parse(data)
    if (d?.channel !== EXTENSION_CHANNEL) return undefined
    const version = String(d.version ?? '')
    if (d.refused === 'site' || d.refused === 'off') return { is: null, ad: false, stuck: false, version, refused: d.refused }
    return d.is === null || typeof d.is === 'number' ? { is: d.is, ad: d.ad === true, stuck: d.stuck === true, version } : undefined
  } catch {
    return undefined
  }
}

const WINDOW_MS = 5000
const ENOUGH_MS = 2400

/** Works out the speed from where the video is at each report, so it is right whatever set the speed. */
export class SpeedMeter {
  private at: { video: number; wall: number }[] = []
  speed: number | undefined

  add(video: number, wall: number): void {
    const last = this.at[this.at.length - 1]
    if (last) {
      const dv = video - last.video, dw = (wall - last.wall) / 1000
      if (dv === 0 && dw < 1.5) return // the same report again
      // Moved to another moment, or stopped for a while: start again from here.
      if (dv < 0 || dw > 3 || dv > dw * (FASTEST + 4) + 1) { this.at = []; this.speed = undefined }
    }
    this.at.push({ video, wall })
    while (this.at.length > 2 && wall - this.at[0].wall > WINDOW_MS) this.at.shift()
    const first = this.at[0]
    const span = wall - first.wall
    if (span < ENOUGH_MS) return
    const raw = ((video - first.video) * 1000) / span
    const step = Math.round(raw * 4) / 4
    this.speed = Math.abs(raw - step) <= 0.07 ? step : Math.round(raw * 10) / 10
  }

  stop(): void {
    this.at = []
    this.speed = undefined
  }
}

export const speedText = (x: number): string => `${Number(x.toFixed(2))}x`

export interface SpeedReason { speed: number; wanted: number; advert?: boolean; loading?: boolean; stuck?: boolean }

/** The line under a playing video: how fast it really goes, and why when that is slower than you chose. */
export function speedStatus({ speed, wanted, advert, loading, stuck }: SpeedReason): string {
  if (advert) return 'An advert is playing at normal speed'
  const now = `Playing at ${speedText(speed)}`
  if (speed > wanted - 0.2 && !stuck) return now
  if (stuck) return `${now}. YouTube keeps putting its own speed back`
  return loading ? `${now}, waiting for the video to load. A lower quality helps: 480p in the video’s settings` : now
}
