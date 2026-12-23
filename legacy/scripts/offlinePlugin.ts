/** Writes dist/sw.js: the offline worker, with the list of this build's files. No dependency needed. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

const PUBLIC = ['manifest.webmanifest', 'favicon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']
/** Older font formats are left out: every browser with offline support reads woff2. */
const KEEP = /\.(js|mjs|css|woff2|png|webp)$/

export function offline(): Plugin {
  return {
    name: 'courseflow-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter((f) => KEEP.test(f) || f === 'index.html').sort()
      const files = [...built, ...PUBLIC].map((f) => `./${f}`)
      const template = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
      const page = bundle['index.html']
      const version = createHash('sha256')
        .update(files.join('\n'))
        .update(template)
        .update(page?.type === 'asset' ? String(page.source) : '')
        .digest('hex')
        .slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace("PREFIX + '__VERSION__'", `PREFIX + '${version}'`).replace('const FILES = __FILES__', `const FILES = ${JSON.stringify(files)}`),
      })
    },
  }
}
