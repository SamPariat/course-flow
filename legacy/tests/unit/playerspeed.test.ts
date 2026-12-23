// The player's real speed is measured from the video, and it only listens to answers in the extension's own format.
import { EXTENSION_VERSION, fromExtension, oldExtension, SpeedMeter, speedStatus, speedText, takesExtension, toExtension, withSite } from '../../src/lib/playerSpeed'
import { readFileSync } from 'node:fs'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
/** Reports every 250 ms from a video running at `rate`, with the jitter a real player has. */
const run = (m: SpeedMeter, rate: number, from = 0, ms = 6000, t0 = 0) => {
  for (let t = 0; t <= ms; t += 250) m.add(from + ((t + (t % 500 ? 40 : -40)) / 1000) * rate, t0 + t)
}
for (const r of [1, 1.25, 2, 2.25, 3, 3.75, 4]) {
  const m = new SpeedMeter(); run(m, r)
  ok(m.speed === r, `measures ${r}x (${m.speed})`)
}
const odd = new SpeedMeter(); run(odd, 2.6)
ok(odd.speed === 2.6 && speedText(2.6) === '2.6x' && speedText(3) === '3x', 'a speed between the steps is shown as it is')
const m = new SpeedMeter(); m.add(0, 0); m.add(1, 1000)
ok(m.speed === undefined, 'nothing is claimed before it has watched long enough')
run(m, 3, 100, 6000, 10_000)
ok(m.speed === 3, 'a jump to another moment is not taken for speed')
run(m, 1, 200, 7000, 20_000)
ok(m.speed === 1, 'and it follows when the speed changes')
m.stop()
ok(m.speed === undefined, 'a paused video has no speed')

const back = fromExtension(JSON.stringify({ channel: 'courseflow-speed', is: 3, ad: false, version: '1.0' }))
ok(back?.is === 3 && back.ad === false, "the extension's answer is read")
ok([undefined, 5, 'x', '{', '{}', JSON.stringify({ channel: 'widget', is: 3 }), JSON.stringify({ channel: 'courseflow-speed', is: 'fast' })].every((x) => fromExtension(x) === undefined), 'anything else is ignored')
ok(JSON.parse(toExtension(3)).want === 3 && JSON.parse(toExtension(null)).want === null, 'it is asked for a speed, or to let go')

const list = readFileSync('extension/sites.js', 'utf8')
ok(withSite(list, 'https://my-site.vercel.app/#/settings').includes("const DEFAULT_SITES = ['https://my-site.vercel.app', 'http://localhost:5173', 'http://localhost:4173']"), "the download has your site's address on its list")
ok(withSite(list, 'http://localhost:4173').split('\n').find((x) => x.startsWith('const DEFAULT_SITES'))?.match(/localhost:4173/g)?.length === 1, 'an address already there is not added twice')
const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
ok(takesExtension(chrome) && takesExtension(`${chrome} Edg/140.0.0.0`), 'Chrome and Edge on a computer can take it')
ok(!takesExtension(chrome.replace('Safari', 'Mobile Safari')) && !takesExtension('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'), 'a phone or Firefox cannot, and is told so')

// The extension's own files.
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'))
ok(manifest.version === EXTENSION_VERSION, `the site knows the version it hands out (${manifest.version})`)
ok(typeof manifest.key === 'string' && manifest.permissions.join() === 'storage' && manifest.content_scripts.length === 1, 'one identity wherever it is unzipped, and no new permission')
ok(oldExtension('1.0') && !oldExtension(EXTENSION_VERSION) && !oldExtension('1.10') && !oldExtension('2.0') && oldExtension(''), 'an older copy is noticed')
const no = fromExtension(JSON.stringify({ channel: 'courseflow-speed', refused: 'site', version: '1.1' }))
ok(no?.refused === 'site' && no.is === null, 'an address that is not on its list is told apart from no extension')
const { mergeSites } = new Function(`${list}; return { mergeSites }`)() as { mergeSites: (s: unknown, k: unknown, b: string[]) => { sites: string[]; known: string[] } }
const L = ['http://localhost:5173', 'http://localhost:4173'], A = 'https://a.vercel.app', B = 'https://b.vercel.app'
ok(mergeSites(null, null, [A, ...L]).sites.join() === [A, ...L].join(), 'a new copy starts with the addresses it came with')
ok(mergeSites([B, L[0]], null, [A, ...L]).sites.join() === [B, L[0], A].join(), "over version 1.0's list: yours kept, the new address added, the one you removed still gone")
ok(!mergeSites([B], [A, ...L], [A, ...L]).sites.includes(A), 'an address you removed does not come back')

ok(speedStatus({ speed: 3, wanted: 3 }) === 'Playing at 3x' && speedStatus({ speed: 3, wanted: 3, loading: true }) === 'Playing at 3x', 'the speed you chose needs no reason')
ok(/^Playing at 2\.3x, waiting for the video to load/.test(speedStatus({ speed: 2.3, wanted: 4, loading: true })), 'a slower one says it is loading')
ok(/YouTube keeps putting/.test(speedStatus({ speed: 2, wanted: 4, stuck: true })) && /advert/.test(speedStatus({ speed: 1, wanted: 4, advert: true })), 'or that YouTube holds it, or that an advert is on')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
