/** What the site already has for one syllabus topic: its lectures and its book sections, found by name. */
import type { PlaylistVideo, Resource, Syllabus, Topic } from '../types/models'
import { topicName } from './derive'
import { lectureName } from './classroom'

const list = (s: string) => new Set(s.split(' '))
/** Words that say nothing about the subject. */
const SMALL = list('and the for with from its their into using use between versus overview introduction intro basic basics concept concepts fundamental various other etc part review comparison algorithm problem protocol technique method approach issue layered model based system case study latest modern traditional simple software development wave')
/** Words that mean something only next to another one: "management" is no topic, "disk management" is. */
const VAGUE = list('management service feature structure operation component hardware interface function type criteria design access control objective efficiency computing standard application goal architecture analysis format window implementation class property signal network data layer time space unit connection frame security threat performance process operating digital communication search subsystem kernel routing device link quality requirement allocation number user file memory program code graph tree matrix noise error power level state test testing software project requirement metric estimation planning risk reliability maintenance')
const SAME: [RegExp, string][] = [
  [/go[- ]back[- ]n\b/gi, 'gobackn'], [/\bnon[- ](?=[a-z])/gi, 'non'], [/\bi\s*\/\s*o\b/gi, 'inputoutput'], [/colou?ring/gi, 'coloring'], [/travell?ing sales\w*/gi, 'tsp'],
  [/\bworld wide web\b/gi, 'www'], [/domain name system/gi, 'dns'], [/file transfer protocol/gi, 'ftp'], [/leas?t cost/gi, 'leastcost'], [/multi(ple)?[- ]?processors?/gi, 'multiprocessor'],
  [/critical[- ]section/gi, 'criticalsection'], [/two[- ]phase/gi, 'twophase'], [/free[- ]space/gi, 'freespace'], [/distan(t|ce)[- ]vector/gi, 'distancevector'], [/link[- ]state/gi, 'linkstate'],
  [/wi-?fi/gi, 'wifi'], [/stop[- ]and[- ]+wait/gi, 'stopwait'], [/border gateway protocol/gi, 'bgp'], [/carrier sense multiple access/gi, 'csma'], [/divide\s*(&|and)\s*conquer/gi, 'divideconquer'], [/fractional knapsack/gi, 'knapsack greedy'], [/frame format/gi, 'header format'], [/page interrupt fault/gi, 'page fault'],
]

/** "Deadlock Prevention & Avoidance" → ["deadlock", "prevention", "avoidance"]. Plurals are cut back so they meet. */
export function keywords(text: string): string[] {
  for (const [from, to] of SAME) text = text.replace(from, to)
  // Two letters are kept when they are a name: IP, AM, NP.
  const words = text.replace(/[’']/g, '').replace(/[^A-Za-z0-9+/]+/g, ' ').split(' ').filter((w) => w.length > 2 || /^[A-Z][A-Z0-9]$/.test(w)).map((w) => w.toLowerCase())
  return [...new Set(words.map((w) => (w.length > 4 ? w.replace(/ies$/, 'y').replace(/(?<=ss|ch|sh|x)es$/, '').replace(/(?<![su])s$/, '') : w)))].filter((w) => !SMALL.has(w))
}

/** A topic's title as the separate things it names: "TCP Services, Features" is two. */
function pieces(title: string): string[][] {
  const inner = [...title.matchAll(/\(([^)]*)\)/g)].map((m) => m[1])
  const outer = title.replace(/\([^)]*\)/g, ' ')
  const cut = (s: string) => s.split(/\s+(?:and|vs\.?|or)\s+|\s[-–—]\s?|[-–—]\s|[,;:&–—]/)
  const all = [[outer], cut(outer), inner.flatMap(cut)].flat().map(keywords).filter((k) => k.length)
  return [...new Map(all.map((k) => [k.join(' '), k])).values()]
}

/**
 * Which of these titles are about the topic, best first. A title counts when it carries every word of one of the things the topic names;
 * a vague word also needs the heading the topic sits under, and a single word must be one that few titles share.
 */
export function aboutTopic(topic: Pick<Topic, 'title' | 'group'>, titles: string[], few = 8): number[] {
  // A lecture's name ends where its search words begin: "… | PCM Vs DPCM | Digital Communication by …".
  const names = titles.map((t) => t.split(' | ')[0].replace(/^\s*\d+[.)]\s+/, '').replace(/\s(in|of) (analog|digital) communication\b(?! system).*$/i, ''))
  const have = names.map((t) => new Set(keywords(t)))
  const heading = keywords(topic.group ?? '')
  const whole = keywords(topic.title)
  const score = new Map<number, number>()
  for (const want of pieces(topic.title)) {
    const clear = want.filter((w) => !VAGUE.has(w))
    // Under a heading, a vague word needs one of the heading's own words with it.
    const own = heading.filter((w) => !VAGUE.has(w) && !want.includes(w))
    const near = clear.length || want.length > 1 ? undefined : own.length ? own : heading.filter((w) => !want.includes(w))
    if (near && !near.length) continue
    let hits = have.flatMap((h, i) => (want.every((w) => h.has(w)) && (!near || (own.length ? near.some((w) => h.has(w)) : near.every((w) => h.has(w)))) ? [i] : []))
    // Too many share the word: those under the topic's heading ("Disk" for scheduling), or about nothing else ("Subnetting").
    if (!near && (want.length === 1 || !clear.length) && hits.length > few) {
      const under = own.length ? hits.filter((i) => own.every((w) => have[i].has(w))) : []
      hits = under.length ? under : hits.filter((i) => have[i].size === want.length)
    }
    for (const i of hits) {
      const shared = [...whole, ...heading].filter((w) => have[i].has(w)).length
      score.set(i, Math.max(score.get(i) ?? 0, shared - have[i].size / 100))
    }
  }
  // The topic's name, word for word, inside a title: "File system" in "File-System Mounting".
  const plain = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map((w) => (w.length > 4 ? w.replace(/s$/, '') : w)).join(' ')} `
  const said = plain(topic.title)
  if (said.trim().includes(' ')) {
    const hits = names.flatMap((t, i) => (plain(t).includes(said) ? [i] : []))
    if (hits.length <= few * 2) for (const i of hits) score.set(i, (score.get(i) ?? 0) + 1)
  }
  return [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([i]) => i)
}

export interface TopicLecture { res: Resource; video: PlaylistVideo }

/** The lectures that teach a topic: the ones you linked, the one the plan names, then those that carry its name. */
export function topicLectures(topic: Topic, lists: Resource[], known?: { resId: string; videoId: string }, max = 6): TopicLecture[] {
  const all = lists.filter((r) => !r.sameAs).flatMap((res) => (res.videos ?? []).map((video) => ({ res, video })))
  const first = all.filter((x) => x.video.topicIds?.includes(topic.id) || (known && x.res.id === known.resId && x.video.id === known.videoId))
  const named = aboutTopic(topic, all.map((x) => lectureName(x.video.title).name)).map((i) => all[i]).filter((x) => !first.includes(x))
  const shown = [...first, ...named].slice(0, max)
  return shown.sort((a, b) => all.indexOf(a) - all.indexOf(b))
}

/** Topics listed more than once in a syllabus, each with the copies after the first. */
export function repeatedTopics(syllabus: Syllabus): { keep: Topic; extra: Topic[] }[] {
  const by = new Map<string, Topic[]>()
  for (const u of syllabus.units) for (const t of u.topics) {
    const name = topicName(t)
    // "deadlock prevention" and, under the heading Deadlocks, "prevention" are the same topic.
    const k = `${u.id}|${keywords(name).sort().join(' ') || name.toLowerCase()}`
    by.set(k, [...(by.get(k) ?? []), t])
  }
  return [...by.values()].filter((l) => l.length > 1).map(([keep, ...extra]) => ({ keep, extra }))
}
