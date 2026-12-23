// The site addresses CourseFlow Speed works on. Shared by the settings page and the player script.
const DEFAULT_SITES = ['http://localhost:5173', 'http://localhost:4173']
/** What version 1.0 came with, before the list remembered which addresses a download had brought. */
const FIRST_SITES = ['http://localhost:5173', 'http://localhost:4173']

/** "mysite.vercel.app/#/classroom" → "https://mysite.vercel.app"; undefined when it is not a site address. */
function siteAddress(text) {
  const t = String(text).trim()
  if (!t) return undefined
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `${/^(localhost|127\.)/i.test(t) ? 'http' : 'https'}://${t}`)
    return /^https?:$/.test(u.protocol) && (u.hostname.includes('.') || u.hostname === 'localhost') ? u.origin : undefined
  } catch {
    return undefined
  }
}

/**
 * Your list, plus any address this download brought that the list has not met yet. An address you removed stays removed:
 * `known` holds every address a download has brought since you first changed the list.
 */
function mergeSites(saved, known, brought) {
  if (!Array.isArray(saved)) return { sites: [...brought], known: [...brought] }
  const met = Array.isArray(known) ? known : FIRST_SITES
  return { sites: [...new Set([...saved, ...brought.filter((s) => !met.includes(s))])], known: [...new Set([...met, ...brought])] }
}

const readSettings = async () => {
  const s = await chrome.storage.local.get({ sites: null, known: null, on: true, asking: null })
  return { ...mergeSites(s.sites, s.known, DEFAULT_SITES), on: s.on !== false, asking: typeof s.asking === 'string' ? s.asking : null }
}
