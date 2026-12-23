/**
 * Playing YouTube lectures on the page. Claude's artifact pages may not embed other sites (the frame and its security
 * policy block them), so there the page links to YouTube instead; a copy you host yourself (Vercel, or `npm run dev`)
 * plays them in place. VITE_EMBED_VIDEOS=0 or 1 at build time overrides the check.
 */
const BLOCKED_HOSTS = /(^|\.)(claude\.ai|claude\.site|claudeusercontent\.com|anthropic\.com)$/i

export function canEmbedVideos(host = typeof location === 'undefined' ? '' : location.hostname, flag = import.meta.env?.VITE_EMBED_VIDEOS as string | undefined, ancestors = ancestorHosts()): boolean {
  if (flag === '0') return false
  if (flag === '1') return true
  return !!host && !BLOCKED_HOSTS.test(host) && !ancestors.some((a) => BLOCKED_HOSTS.test(a))
}

/** Hosts of the pages this one is framed in (where the browser tells; Chrome and Safari do). */
function ancestorHosts(): string[] {
  try {
    const list = typeof location === 'undefined' ? undefined : (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins
    return list ? Array.from(list, (o) => new URL(o).hostname) : []
  } catch {
    return []
  }
}

/** The 11-character video id in a YouTube link (watch?v=, youtu.be/, /embed/, /shorts/), or undefined. */
export function youTubeId(url: string | undefined): string | undefined {
  if (!url) return undefined
  const m = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})(?![\w-])/.exec(url)
  return m?.[1]
}

/** The privacy-enhanced player address (no cookies until the video plays). */
export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`
