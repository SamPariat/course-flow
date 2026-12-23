/**
 * Small bridge to the Claude artifact runtime, when the app runs inside it.
 * Everything degrades: outside Claude (e.g. `npm run dev`) files download the usual way.
 */

interface ClaudeRuntime {
  use(name: string): Promise<unknown>
}
interface DownloadsNs {
  save(o: { filename: string; data: string }): Promise<unknown>
}

function runtime(): ClaudeRuntime | undefined {
  try {
    const c = (window as unknown as { claude?: ClaudeRuntime }).claude
    return c && typeof c.use === 'function' ? c : undefined
  } catch {
    return undefined
  }
}

let downloads: Promise<DownloadsNs | null> | undefined

/** Resolve the downloads capability once (it can take a moment). */
export function warmUpPlatform(): void {
  void downloadsNs()
}

function downloadsNs(): Promise<DownloadsNs | null> {
  if (!downloads) {
    const r = runtime()
    downloads = r ? r.use('downloads').then((x) => (x as DownloadsNs | null) ?? null, () => null) : Promise.resolve(null)
  }
  return downloads
}

export type SaveResult = 'saved' | 'declined' | 'unavailable'

export async function saveTextFile(filename: string, data: string, mime = 'application/json'): Promise<SaveResult> {
  if (runtime()) {
    const ns = await downloadsNs()
    if (!ns) return 'unavailable'
    try {
      await ns.save({ filename, data })
      return 'saved'
    } catch {
      return 'declined'
    }
  }
  return saveBlob(filename, new Blob([data], { type: mime })) ? 'saved' : 'unavailable'
}

/** Saves a file from the page itself, the ordinary way. */
export function saveBlob(filename: string, blob: Blob): boolean {
  try {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return true
  } catch {
    return false
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.append(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}
