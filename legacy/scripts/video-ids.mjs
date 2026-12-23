// npm run videos                 looks up each lecture's own YouTube video with your free API key (YOUTUBE_API_KEY in .env.local)
// npm run videos -- links.csv    the same from a sheet you made: a row for each video, with its link, title and length
// Writes src/courseplanner/videoIds.json, which the site uses. The key is only sent to Google, and never written anywhere.
import { build } from 'esbuild'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const API = process.env.YOUTUBE_API_BASE || 'https://www.googleapis.com/youtube/v3' // another address only in the tests
const OUT = process.env.VIDEO_IDS_OUT || 'src/courseplanner/videoIds.json'
const REGION = process.env.YOUTUBE_REGION || 'IN'
const stop = (why) => { console.error(`\n${why}`); process.exit(1) }

mkdirSync('node_modules/.tmp', { recursive: true })
const bundle = 'node_modules/.tmp/video-lectures.mjs'
await build({
  stdin: { contents: "export { lecturesToFind } from './src/courseplanner/CourseFlow'; export * from './src/lib/videoMatch'; export { VIDEO_LISTS } from './src/courseplanner/catalog'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: bundle, external: ['*?raw'], jsx: 'automatic', loader: { '.png': 'dataurl', '.css': 'empty' }, define: { 'import.meta.env': '{}' }, logLevel: 'error',
})
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const { isoSeconds, lecturesToFind, matchVideos, VIDEO_LISTS, videosInSheet } = await import(pathToFileURL(resolve(bundle)).href)

const file = process.argv[2]
const saved = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { ids: {}, blocked: {} }

function key() {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY.trim()
  const text = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : ''
  return /^\s*YOUTUBE_API_KEY\s*=\s*["']?([^"'\s#]+)/m.exec(text)?.[1]
}

async function ask(path, params, k) {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { 'X-Goog-Api-Key': k } })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error?.message?.replace(/<[^>]+>/g, '') || `YouTube answered ${res.status}`)
  return body
}

async function playlist(list, k) {
  const ids = []
  for (let pageToken = ''; ;) {
    const page = await ask('playlistItems', { part: 'contentDetails', playlistId: list, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, k)
    ids.push(...(page.items ?? []).map((x) => x.contentDetails?.videoId).filter(Boolean))
    pageToken = page.nextPageToken
    if (!pageToken) break
  }
  const videos = []
  for (let i = 0; i < ids.length; i += 50) {
    const page = await ask('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(','), maxResults: '50' }, k)
    for (const v of page.items ?? []) {
      const region = v.contentDetails?.regionRestriction
      const shut = (region?.blocked?.includes(REGION)) || (region?.allowed && !region.allowed.includes(REGION))
      videos.push({ id: v.id, title: v.snippet?.title ?? '', sec: isoSeconds(v.contentDetails?.duration ?? ''), blocked: v.status?.privacyStatus === 'private' ? 'gone' : shut ? 'region' : v.status?.embeddable === false ? 'embed' : undefined })
    }
  }
  // Back in the playlist's own order.
  return videos.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}

const k = file ? undefined : key()
if (file && !existsSync(file)) stop(`There is no file ${file}.`)
if (!file && !k) stop('No API key. Put YOUTUBE_API_KEY=… in .env.local (SETUP.md says where to get one), or give a sheet of links:\n  npm run videos -- links.csv')
const sheet = file ? videosInSheet(readFileSync(file, 'utf8')) : undefined
if (sheet && !sheet.length) stop('No row with a YouTube video link and a title was found in that file. A playlist link alone is not enough. Save the sheet as CSV first.')

const next = { checked: new Date().toISOString().slice(0, 10), ids: { ...saved.ids }, blocked: { ...saved.blocked } }
let failed = 0
for (const { course, list, from, count } of VIDEO_LISTS) {
  const { name, lectures } = lecturesToFind(course)
  const mine = lectures.slice(from, count === undefined ? undefined : from + count)
  let videos = sheet
  if (!videos) {
    try { videos = await playlist(list, k) } catch (e) { failed++; console.log(`\n${name}, lectures ${from + 1}–${from + mine.length}\n  Could not read the playlist: ${e.message}`); continue }
  }
  // A list that only has whole minutes is matched to the minute.
  const { ids, missing } = matchVideos(mine, videos, mine.every((l) => l.sec % 60 === 0) ? 60 : 3)
  const found = ids.filter(Boolean).length
  if (sheet && !found) continue
  const row = next.ids[course] ?? []
  ids.forEach((id, i) => { if (id || !sheet) row[from + i] = id })
  next.ids[course] = Array.from(row, (x) => x ?? '')
  if (!sheet) for (const v of videos) { if (v.blocked) next.blocked[v.id] = v.blocked; else delete next.blocked[v.id] }
  const shut = ids.map((id, i) => ({ n: from + i + 1, why: next.blocked[id] })).filter((x) => x.why)
  console.log(`\n${name}, lectures ${from + 1}–${from + mine.length}\n  ${found} of ${mine.length} have their own video${shut.length ? `; ${shut.length} cannot play on other sites` : ''}.`)
  for (const m of missing.slice(0, 20)) console.log(`  ${from + m.at + 1}. ${m.title.slice(0, 80)}: no video with this name and length${m.closest ? ` (closest: ${m.closest.slice(0, 60)})` : ''}`)
  if (missing.length > 20) console.log(`  and ${missing.length - 20} more`)
  const WHY = { embed: 'the channel allows it on YouTube only', gone: 'private', region: `not shown in ${REGION}` }
  for (const s of shut.slice(0, 20)) console.log(`  ${s.n}. cannot play here: ${WHY[s.why]}`)
  if (shut.length > 20) console.log(`  and ${shut.length - 20} more`)
}
if (failed === VIDEO_LISTS.length) stop('Nothing was changed.')
// Only what a lecture uses is kept.
const used = new Set(Object.values(next.ids).flat())
next.blocked = Object.fromEntries(Object.entries(next.blocked).filter(([id]) => used.has(id)).sort())
writeFileSync(OUT, `${JSON.stringify(next, null, 1)}\n`)
console.log(`\nSaved in ${OUT}. Build or deploy the site again to use it.`)
if (sheet) console.log('A sheet cannot say which videos may play on other sites; the player tells you when one does not.')
