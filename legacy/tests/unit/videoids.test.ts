// Finding each lecture's own video: by title and length, never by place alone; and `npm run videos` itself against a stand-in for YouTube.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VIDEO_LISTS } from '../../src/courseplanner/catalog'
import { lecturesToFind } from '../../src/courseplanner/CourseFlow'
import saved from '../../src/courseplanner/videoIds.json'
import { isoSeconds, matchVideos, videosInSheet, type Video } from '../../src/lib/videoMatch'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const id = (n: number, p = 'v') => `${p}${String(n).padStart(10, '0')}`

ok(isoSeconds('PT12M45S') === 765 && isoSeconds('PT1H2M3S') === 3723 && isoSeconds('P1DT1S') === 86401 && isoSeconds('x') === undefined, "YouTube's lengths are read")
const ef = lecturesToFind('adc_ef').lectures
ok(ef.length === 218 && ef[3].sec === 831, `Engineering Funda's 218 lectures (${ef.length}, ${ef[3].sec}s)`)
const analog = ef.slice(0, 98), asVideos = (l: typeof ef, p = 'v'): Video[] => l.map((x, i) => ({ id: id(i, p), ...x }))
ok(matchVideos(analog, asVideos(analog)).ids.every((x, i) => x === id(i)), 'the same playlist matches one to one, with five lectures of the same name')
const moved = [{ id: 'newfirstvid', title: 'Welcome to the channel', sec: 60 }, ...asVideos(analog).filter((_, i) => i !== 9).reverse()]
const m = matchVideos(analog, moved)
ok(m.ids.every((x, i) => x === (i === 9 ? '' : id(i))) && m.missing.length === 1 && m.missing[0].at === 9, `added, removed and reordered videos do not shift the others (${JSON.stringify(m.missing).slice(0, 160)})`)
ok(matchVideos([{ title: 'Sampling theorem', sec: 600 }], [{ id: id(1), title: 'Line coding', sec: 600 }]).ids[0] === '', 'the same place and length with another name is not taken')
ok(matchVideos([{ title: 'Sampling theorem', sec: 600 }], [{ id: id(1), title: 'Sampling theorem', sec: 1500 }]).ids[0] === '', 'nor the same name with another length')
const sheet = videosInSheet(`Lecture,Link,Duration\n"Block Diagram, Basics",https://www.youtube.com/watch?v=${id(7)}&list=PL1,0:12:45\nNo link,,1:00\nShort one,https://youtu.be/${id(8)},\nPlaylist,https://www.youtube.com/playlist?list=PL1,\n`)
ok(sheet.length === 2 && sheet[0].title === 'Block Diagram, Basics' && sheet[0].sec === 765 && sheet[1].id === id(8) && sheet[1].sec === undefined, 'a sheet of links is read, quotes and all')
ok(VIDEO_LISTS.every((x) => lecturesToFind(x.course).lectures.length > x.from), 'every playlist belongs to a course with lectures')
ok(Object.entries(saved.ids as Record<string, string[]>).every(([c, l]) => VIDEO_LISTS.some((x) => x.course === c) && l.every((x) => x === '' || /^[\w-]{11}$/.test(x))), 'the ids in the project are whole')

// The command, end to end.
const lists = new Map(VIDEO_LISTS.map((x, n) => [x.list, lecturesToFind(x.course).lectures.slice(x.from, x.count === undefined ? undefined : x.from + x.count).map((l, i) => ({ id: id(i, String.fromCharCode(97 + n)), ...l }))]))
const byId = new Map([...lists.values()].flat().map((v) => [v.id, v]))
const KEY = 'test-key-1234', asked: string[] = [], keys = new Set<unknown>()
const server = createServer((req, res) => {
  const u = new URL(req.url!, 'http://x'); asked.push(req.url!); keys.add(req.headers['x-goog-api-key'])
  const send = (code: number, b: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)) }
  if (req.headers['x-goog-api-key'] !== KEY) return send(400, { error: { message: 'API key not valid.' } })
  if (u.pathname.endsWith('/playlistItems')) {
    const all = lists.get(u.searchParams.get('playlistId')!)!, at = Number(u.searchParams.get('pageToken') || 0)
    return send(200, { items: all.slice(at, at + 50).map((v) => ({ contentDetails: { videoId: v.id } })), ...(at + 50 < all.length ? { nextPageToken: String(at + 50) } : {}) })
  }
  const items = u.searchParams.get('id')!.split(',').map((x) => byId.get(x)!)
  send(200, { items: items.map((v) => ({ id: v.id, snippet: { title: v.title }, contentDetails: { duration: `PT${v.sec}S`, ...(v.id === id(2, 'a') ? { regionRestriction: { blocked: ['IN'] } } : {}) }, status: { embeddable: v.id !== id(1, 'a'), privacyStatus: 'public' } })) })
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const dir = mkdtempSync(join(tmpdir(), 'cf-videos-')), out = join(dir, 'ids.json')
const run = (args: string[], key?: string) => new Promise<{ code: number | null; text: string }>((done) => {
  const env: NodeJS.ProcessEnv = { ...process.env, YOUTUBE_API_BASE: `http://127.0.0.1:${(server.address() as { port: number }).port}`, VIDEO_IDS_OUT: out, NO_PROXY: '127.0.0.1' }
  if (key) env.YOUTUBE_API_KEY = key; else delete env.YOUTUBE_API_KEY
  const c = spawn(process.execPath, ['scripts/video-ids.mjs', ...args], { env }); let text = ''
  c.stdout.on('data', (d) => { text += d }); c.stderr.on('data', (d) => { text += d }); c.on('close', (code) => done({ code, text }))
})
const bad = await run([], 'wrong')
ok(bad.code === 1 && /API key not valid/.test(bad.text) && !bad.text.includes('wrong'), 'a wrong key stops with the reason, changes nothing and is not printed')
const good = await run([], KEY)
const got = JSON.parse(readFileSync(out, 'utf8'))
ok(good.code === 0 && got.ids.adc_ef.length === 218 && got.ids.adc_ef.every(Boolean) && got.ids.adc_ef[98] === id(0, 'b'), `all 218 Engineering Funda lectures from both playlists (${good.text.split('\n')[2]?.trim()})`)
ok(got.ids.os_full.length === 71 && got.ids.cn_full.length === 130 && got.ids.striver.length === 315 && got.ids.abdul_bari.every(Boolean), 'and the free lectures of the other courses')
ok(got.blocked[id(1, 'a')] === 'embed' && got.blocked[id(2, 'a')] === 'region' && Object.keys(got.blocked).length === 2 && /2\. cannot play here/.test(good.text), 'with those that cannot play on other sites')
ok(!asked.some((x) => x.includes(KEY)) && !JSON.stringify(got).includes(KEY) && !good.text.includes(KEY), 'the key is in no address, no file and no output')
const csv = join(dir, 'links.csv'); writeFileSync(csv, `Title,Link\n"${ef[0].title}",https://www.youtube.com/watch?v=${id(55, 'z')}\n`)
await run([csv])
const after = JSON.parse(readFileSync(out, 'utf8'))
ok(after.ids.adc_ef[0] === id(55, 'z') && after.ids.adc_ef[1] === id(1, 'a'), 'a sheet fills in what it has and leaves the rest')
server.close()
const real = saved.ids as Record<string, string[]>
ok(VIDEO_LISTS.every((x) => { const n = x.count === undefined ? lecturesToFind(x.course).lectures.length : x.from + x.count; return real[x.course]?.length >= n && real[x.course].slice(x.from, n).every(Boolean) }), 'every free lecture of the planner has its own video')
ok(Object.values(real).every((l) => new Set(l).size >= l.length - 1), 'and no two lectures share one, except the closing video both Engineering Funda playlists end with')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
