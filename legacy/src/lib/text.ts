/** Lower-case, accent-free, single-spaced text for matching. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[“”"‘’']/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Rough plain text of Markdown, for previews and search. */
export function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
}

/** A piece of `text` around the first query word found in it. */
export function snippet(text: string, words: string[], len = 140): string {
  const t = text.replace(/\s+/g, ' ').trim()
  const low = norm(t)
  let at = -1
  for (const w of words) {
    const i = low.indexOf(w)
    if (i >= 0 && (at < 0 || i < at)) at = i
  }
  if (at < 0 || t.length <= len) return truncate(t, len)
  const start = Math.max(0, at - Math.floor(len / 3))
  const piece = t.slice(start, start + len)
  return (start > 0 ? '…' : '') + piece + (start + len < t.length ? '…' : '')
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

/** A syllabus source as a person would name it, without how it reached the site. */
export const sourceName = (label: string): string => label.replace(/\s*\((?:image|photo|text) you sent\)/i, '').replace(/ you typed in the chat/i, '').trim()
