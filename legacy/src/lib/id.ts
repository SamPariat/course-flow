export function uid(prefix = ''): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return prefix + crypto.randomUUID().slice(0, 12)
  } catch {
    /* fall through */
  }
  return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}
