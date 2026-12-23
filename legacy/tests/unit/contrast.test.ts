// The theme's colours, read from src/index.css, meet WCAG 2.2 AA where the app puts them together.
import { readdirSync, readFileSync } from 'node:fs'
import { BEAM_COLOUR, BEAM_PEAK, BEAMS } from '../../src/components/layout/backdropArt'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

const css = readFileSync(process.env.THEME_CSS ?? 'src/index.css', 'utf8')
const token = (name: string): string => {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))
  if (!m) { ok(false, `--color-${name} is defined as a hex colour`); return '#000000' }
  return m[1]
}
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const need = (fg: string, bg: string, min: number, what: string) => {
  const r = ratio(token(fg), token(bg))
  ok(r >= min, `${what}: ${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`)
}

// The darker sample's surfaces (PRD "darker look", section 1).
for (const [name, hex] of [['zinc-950', '#090707'], ['second', '#110f0d'], ['zinc-900', '#110f0d'], ['zinc-800', '#25211e'], ['accent-600', '#581f1e'], ['selected', '#451918'], ['selected-line', '#632221']] as const)
  ok(token(name) === hex, `--color-${name} is ${hex}`)
ok(BEAM_PEAK <= 0.04, `the beams are about half as strong as before (peak ${BEAM_PEAK})`)
need('zinc-100', 'selected', 4.5, 'text on the current menu item')
// Colours written out by hand must not stay behind on the old, lighter surfaces. (The logo keeps its own colours.)
const old = /#(0d0d0d|191716|141312|201d1b|302a27|963333)\b/i
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
// index.html and the manifest colour the loading screen and the browser's own bar
const stale = [...walk('src'), 'index.html', 'public/manifest.webmanifest'].filter((f) => /\.(tsx?|css|html|webmanifest)$/.test(f) && !f.endsWith('Logo.tsx') && old.test(readFileSync(f, 'utf8')))
ok(stale.length === 0, `no file still writes an old surface colour by hand (${stale.join(', ') || 'none'})`)

const surfaces = ['zinc-950', 'second', 'zinc-900', 'raised']
for (const bg of surfaces) {
  need('zinc-100', bg, 4.5, 'main text')
  need('zinc-300', bg, 4.5, 'body text')
  need('zinc-400', bg, 4.5, 'secondary text')
  need('zinc-500', bg, 4.5, 'quiet text')
  need('accent-400', bg, 4.5, 'red links and small red text')
  need('accent-500', bg, 3, 'red icons and large text')
  need('ok', bg, 4.5, 'done')
  need('warn', bg, 4.5, 'warning')
  need('bad', bg, 4.5, 'error')
  need('zinc-600', bg, 3, 'field and tickbox borders')
}
need('zinc-100', 'accent-600', 4.5, 'text on a main button and the current menu item')
need('zinc-100', 'accent-500', 4.5, 'text on a hovered button')

// The light beams behind the app pages lift the background. Text has to stay readable where they are brightest.
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lit = hex(rgb(token('zinc-950')).map((v, i) => v + BEAM_PEAK * (rgb(BEAM_COLOUR)[i] - v)))
ok(rgb(lit).every((v, i) => v <= rgb('#1d1c1a')[i]), `the brightest beam is ${lit}, no lighter than the planned #1d1c1a`)
ok(BEAMS.every((b, i) => i === 0 || BEAMS[i - 1].x + BEAMS[i - 1].w <= b.x), 'beams do not cross, so their light never adds up')
ok(BEAMS.every((b) => b.strength > 0 && b.strength <= 1), 'no beam is stronger than the peak')
for (const [name, min] of [['zinc-100', 4.5], ['zinc-300', 4.5], ['zinc-400', 4.5], ['zinc-500', 4.5], ['accent-400', 4.5], ['accent-500', 3], ['ok', 4.5], ['warn', 4.5], ['bad', 4.5], ['zinc-600', 3]] as const) {
  const r = ratio(token(name), lit)
  ok(r >= min, `over the brightest beam: ${name} is ${r.toFixed(2)}, needs ${min}`)
}

// The eight subject colours: visible on every surface, and neighbours stay apart for red- and green-blind readers
// (Machado 2009 simulation at full severity, distance in OKLab x100; 8 or more counts as distinct).
const subjects = Array.from({ length: 8 }, (_, i) => css.match(new RegExp(`--subj-${i}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? '#000000')
for (const bg of surfaces) ok(subjects.every((c) => ratio(c, token(bg)) >= 3), `all eight subject colours reach 3:1 on ${bg}`)

const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
const SIM = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
}
const oklab = ([r, g, b]: number[]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const t = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * t, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * t, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * t]
}
for (const [kind, matrix] of Object.entries(SIM)) {
  const seen = subjects.map((c) => oklab(matrix.map((row) => Math.min(1, Math.max(0, row.reduce((sum, k, i) => sum + k * linear(c)[i], 0))))))
  const apart = seen.slice(1).map((c, i) => 100 * Math.hypot(c[0] - seen[i][0], c[1] - seen[i][1], c[2] - seen[i][2]))
  ok(Math.min(...apart) >= 8, `neighbouring subject colours stay apart for ${kind} readers (closest ${Math.min(...apart).toFixed(1)})`)
}
process.exit(fails ? 1 : (console.log('ALL PASSED'), 0))
