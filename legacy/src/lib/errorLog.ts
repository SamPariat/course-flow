/**
 * A short list of what went wrong, kept in this browser. Nothing is sent anywhere: Settings shows it and lets the person
 * copy it to whoever looks after the app. It holds the kind of error, where in the code, and the type of page, never
 * what the person wrote (quoted text, addresses, ids and search words are removed).
 */
export interface ErrorEntry {
  at: string
  name: string
  message: string
  where: string[]
  page: string
  count: number
}

const KEY = 'studyhub.errors'
const KEEP = 20
// Words that are part of the app's own addresses; anything else after the first part is an id.
const ROUTE_WORDS = new Set(['import', 'edit'])

export function scrub(message: string): string {
  const clean = message
    // Quoted text can be anything the person typed. A property name after "reading" says where the fault is, so it stays.
    // Pairs are matched whole (so a closing quote never starts the next one); the ' in "can't" is not a quote.
    .replace(/(\b(?:reading|property|setting) )?("[^"]*"|`[^`]*`|(?<![A-Za-z])'[^']*'|“[^”]*”|‘[^’]*’)/g, (all, after?: string) => (after ? all : '…'))
    .replace(/https?:\/\/[^\s)]+/g, '(address)')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '(e-mail)')
  return clean.length > 200 ? `${clean.slice(0, 200)}…` : clean
}

export function routeOf(hash: string): string {
  const [first, ...rest] = hash.replace(/^#/, '').split('?')[0].split('/').filter(Boolean)
  return first ? `/${[first, ...rest.map((p) => (ROUTE_WORDS.has(p) ? p : ':id'))].join('/')}` : '/'
}

export function readErrors(): ErrorEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function clearErrors(): void {
  try { localStorage.removeItem(KEY) } catch { /* storage is off: there is nothing to clear */ }
}

export function recordError(error: unknown, hash = typeof location === 'undefined' ? '' : location.hash): void {
  try {
    const e = error as { name?: string; message?: string; stack?: string } | null
    const message = scrub(String(e?.message ?? error))
    const where = [...String(e?.stack ?? '').matchAll(/([\w.-]+\.(?:m?js|tsx?)):(\d+):(\d+)/g)].slice(0, 5).map((m) => m[0])
    const entry: ErrorEntry = { at: new Date().toISOString(), name: String(e?.name ?? 'Error').slice(0, 40), message, where, page: routeOf(hash), count: 1 }
    const list = readErrors()
    const last = list[0]
    if (last && last.message === entry.message && last.page === entry.page) list[0] = { ...entry, count: last.count + 1 }
    else list.unshift(entry)
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, KEEP)))
  } catch { /* logging must never cause a second error */ }
}

export function reportText(): string {
  const head = `CourseFlow problem report\nBrowser: ${typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent}`
  const body = readErrors().map((e) => `${e.at}  ${e.page}  ×${e.count}\n  ${e.name}: ${e.message}${e.where.map((w) => `\n    ${w}`).join('')}`)
  return [head, ...body].join('\n\n')
}

/** Catches what the page's own error screens do not. */
export function installErrorLog(): void {
  // "ResizeObserver loop" is a browser notice, not a fault.
  window.addEventListener('error', (e) => { if (!/ResizeObserver loop/.test(e.message)) recordError(e.error ?? e.message) })
  window.addEventListener('unhandledrejection', (e) => recordError(e.reason))
}
