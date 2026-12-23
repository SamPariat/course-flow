// The logo's silver finish: same letter shapes, gradients that each copy of the logo owns, and a flat version for light backgrounds.
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server.browser'
import { Logo } from '../../src/components/ui/Logo'
import { LOGO_COURSE, LOGO_LETTERS, LOGO_TAGLINE } from '../../src/assets/logoPaths'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const all = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => m[1])

const one = renderToStaticMarkup(h(Logo, {}))
const letters = one.match(/<path fill="url\(#([^)]+)\)" fill-rule="evenodd" d="([^"]+)"/)
ok(!!letters && letters[2] === LOGO_LETTERS, 'the letters keep their shapes and are filled with a gradient')
const base = letters && one.match(new RegExp(`<linearGradient id="${letters[1]}"[^>]*>(.*?)</linearGradient>`))
ok(!!base && all(base[1], /stop-color="(#[0-9a-f]+)"/g).join() === '#fffcf4,#ece1db,#d3cbc6,#f3ece6,#cdc4be,#b9b0ab', 'the silver runs through the planned colours')
ok(one.includes(`d="${LOGO_COURSE}"`) && one.includes('stop-color="#c94f4f"') && one.includes('stop-color="#b34444"'), '"Course" keeps its shape and fades in red')
ok(all(one, /stop-color="(#3f3733)"/g).length === 7 && one.includes('<clipPath'), 'seven folds, kept inside the letters')

const ids = (s: string) => all(s, / id="([^"]+)"/g)
const refs = (s: string) => all(s, /url\(#([^)]+)\)/g)
ok(refs(one).length > 8 && refs(one).every((r) => ids(one).includes(r)), 'every gradient it uses is its own')
ok(ids(one).every((i) => /^[A-Za-z0-9_-]+$/.test(i)), 'ids are safe inside url(#…)')
const two = renderToStaticMarkup(h('div', {}, h(Logo, {}), h(Logo, {})))
ok(ids(two).length === 2 * ids(one).length && new Set(ids(two)).size === ids(two).length, 'two logos on a page share no ids')

const light = renderToStaticMarkup(h(Logo, { tone: 'light' }))
ok(!light.includes('Gradient') && light.includes('fill="#1e1b1a"') && light.includes('fill="#963333"'), 'the light version stays flat')
ok(renderToStaticMarkup(h(Logo, { tagline: true })).includes(`d="${LOGO_TAGLINE}"`), 'the tagline is still there when asked for')
ok(one.includes('role="img"') && one.includes('aria-label="CourseFlow"') && renderToStaticMarkup(h(Logo, { title: null })).includes('aria-hidden="true"'), 'named for screen readers, or hidden')
process.exit(fails ? 1 : (console.log('ALL PASSED'), 0))
