import { Marked, type TokenizerAndRendererExtension } from 'marked'
import katex from 'katex'
import DOMPurify from 'dompurify'

/**
 * Markdown with LaTeX maths: $inline$ and $$display$$.
 * The Markdown is sanitised with DOMPurify; KaTeX output (which escapes its input)
 * is put back in after sanitising, through numbered placeholders.
 */

let rendered: string[] = []

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

export function renderTex(latex: string, display = false): string {
  try {
    return katex.renderToString(latex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false })
  } catch {
    return `<code>${escapeHtml(latex)}</code>`
  }
}

function placeholder(latex: string, display: boolean, block: boolean): string {
  rendered.push(renderTex(latex, display))
  const tag = block ? 'div' : 'span'
  return `<${tag} data-mx="${rendered.length - 1}"></${tag}>`
}

const blockMath: TokenizerAndRendererExtension = {
  name: 'blockMath',
  level: 'block',
  start(src) {
    const m = /(^|\n)\$\$/.exec(src)
    return m ? m.index + m[1].length : undefined
  },
  tokenizer(src) {
    const m = /^\$\$([\s\S]+?)\$\$[^\S\n]*(?:\n+|$)/.exec(src)
    if (m) return { type: 'blockMath', raw: m[0], text: m[1].trim() }
    return undefined
  },
  renderer(token) {
    return placeholder(String(token.text), true, true)
  },
}

const inlineMath: TokenizerAndRendererExtension = {
  name: 'inlineMath',
  level: 'inline',
  start(src) {
    for (let i = src.indexOf('$'); i >= 0; i = src.indexOf('$', i + 1)) if (i === 0 || src[i - 1] !== '\\') return i
    return undefined
  },
  tokenizer(src) {
    let m = /^\$\$((?:\\.|[^$\\])+?)\$\$/.exec(src)
    if (m) return { type: 'inlineMath', raw: m[0], text: m[1].trim(), display: true }
    m = /^\$((?:\\.|[^$\\\n])+?)\$(?![0-9])/.exec(src)
    // "$5 and $10" is money, not maths: the content may not start or end with a space.
    if (m && !/^\s|\s$/.test(m[1])) return { type: 'inlineMath', raw: m[0], text: m[1], display: false }
    return undefined
  },
  renderer(token) {
    return placeholder(String(token.text), !!token.display, false)
  },
}

const md = new Marked({ gfm: true, breaks: true })
md.use({ extensions: [blockMath, inlineMath] })

/*
 * Outside addresses. Opening a note must not tell another site that you read it, so nothing in your own text is fetched
 * from elsewhere on its own: a picture becomes a "show" control, and other ways of loading (video, audio, SVG images,
 * style url(), background=, srcset) are removed. Ordinary links still work, because you choose to follow them.
 */
function outsideHost(url: string): string | undefined {
  try {
    const u = new URL(url, location.href)
    return /^https?:$/.test(u.protocol) && u.origin !== location.origin ? u.host : undefined
  } catch {
    return undefined
  }
}

// A backslash can spell "url(" in CSS, so any style that has one is dropped too.
const LOADS = /url\s*\(|image-set|image\s*\(|@import|\\/i

function showPicture(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target.closest('[data-remote-img]') : null
  if (!el) return false
  const img = document.createElement('img')
  img.referrerPolicy = 'no-referrer'
  img.alt = el.getAttribute('data-alt') ?? ''
  img.src = el.getAttribute('data-remote-img') ?? ''
  el.replaceWith(img)
  return true
}

let hooked = false
function ensureHook() {
  if (hooked) return
  hooked = true
  document.addEventListener('click', (e) => { if (showPicture(e.target)) e.preventDefault() })
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && showPicture(e.target)) e.preventDefault() })
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    const style = node.getAttribute('style')
    if (style && LOADS.test(style)) node.removeAttribute('style')
    // SVG attributes such as fill="url(…)" may only point inside the same drawing.
    for (const a of [...node.attributes]) if (a.name !== 'style' && /url\s*\(\s*(?!['"]?#)/i.test(a.value) && /^(fill|stroke|filter|mask|clip-path|cursor|marker.*)$/i.test(a.name)) node.removeAttribute(a.name)
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') ?? ''
      const host = outsideHost(src)
      if (host) {
        const alt = node.getAttribute('alt') ?? ''
        const ask = node.ownerDocument.createElement('span')
        ask.className = 'remote-img'
        ask.setAttribute('role', 'button')
        ask.setAttribute('tabindex', '0')
        ask.setAttribute('data-remote-img', src)
        ask.setAttribute('data-alt', alt)
        ask.textContent = `Show ${alt ? `“${alt}”` : 'picture'} from ${host}`
        node.replaceWith(ask)
      }
      return
    }
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') ?? ''
      if (/^https?:/i.test(href)) {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer')
      }
    }
  })
}

const cache = new Map<string, string>()

export function renderMarkdown(src: string): string {
  const hit = cache.get(src)
  if (hit !== undefined) return hit
  ensureHook()
  rendered = []
  let html: string
  try {
    html = md.parse(src, { async: false }) as string
  } catch {
    html = `<p>${escapeHtml(src)}</p>`
  }
  const math = rendered
  rendered = []
  const clean = DOMPurify.sanitize(html, {
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'video', 'audio', 'source', 'track', 'picture', 'image', 'feimage', 'link'],
    FORBID_ATTR: ['srcset', 'background', 'poster'],
  })
  const out = clean.replace(/<(span|div) data-mx="(\d+)"><\/\1>/g, (_, tag: string, i: string) => {
    const k = math[Number(i)] ?? ''
    return tag === 'div' ? `<div class="math-block">${k}</div>` : k
  })
  if (cache.size > 300) cache.clear()
  cache.set(src, out)
  return out
}
