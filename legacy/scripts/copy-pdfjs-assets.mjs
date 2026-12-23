// Copies the parts of pdf.js the page viewer fetches at run time into public/pdfjs/ (runs before dev and build):
// the image decoders for scanned books (JBIG2, JPEG 2000: WebAssembly with a plain-JavaScript fallback) and the
// standard fonts. Kept out of git-tracked sources so they always match the installed pdf.js version.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'

const from = 'node_modules/pdfjs-dist'
const to = 'public/pdfjs'
rmSync(to, { recursive: true, force: true })
mkdirSync(`${to}/wasm`, { recursive: true })
mkdirSync(`${to}/standard_fonts`, { recursive: true })
// Licence files get a .txt name so every static host serves them as text.
const txt = (f) => (f.startsWith('LICENSE') ? `${f}.txt` : f)
// An old or half-finished install can lack some of these folders: warn instead of stopping the build.
// Fix it with a clean install: delete node_modules, then run `npm ci`.
const missing = []
if (existsSync(`${from}/wasm`)) {
  for (const f of readdirSync(`${from}/wasm`)) {
    if (/^(jbig2|openjpeg)|^LICENSE_(JBIG2|OPENJPEG|PDFJS_JBIG2|PDFJS_OPENJPEG)$/.test(f)) cpSync(`${from}/wasm/${f}`, `${to}/wasm/${txt(f)}`)
  }
} else missing.push('wasm')
if (existsSync(`${from}/standard_fonts`)) {
  for (const f of readdirSync(`${from}/standard_fonts`)) cpSync(`${from}/standard_fonts/${f}`, `${to}/standard_fonts/${txt(f)}`)
} else missing.push('standard_fonts')
if (existsSync(`${from}/LICENSE`)) cpSync(`${from}/LICENSE`, `${to}/LICENSE.txt`)
if (missing.length) {
  console.warn(`WARNING: node_modules/pdfjs-dist has no ${missing.join(' or ')} folder, so it is not the version this project expects.`)
  console.warn('Scanned books may not display. Delete node_modules and run `npm ci` to install the right version.')
} else console.log('pdf.js assets copied to public/pdfjs')
