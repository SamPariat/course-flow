/**
 * The lectures of each course as the Classroom lists them: name, real length, the chapter or section it belongs to,
 * whether it is paid, where it plays, and which planner hours ticking it marks done.
 */
import { udemyPlaces } from './abTicks'
import { AB_UDEMY } from './abUdemy'
import { AB_YT_UNITS } from './abYoutube'
import { blockedVideo, videoId } from './videoIds'
import type { Blocked } from '../lib/playerErrors'

export interface CourseLecture {
  /** Stays the same whatever the planner's choices, so notes and your place stay with the lecture. */
  id: string
  title: string
  /** Real length in seconds. */
  sec: number
  /** The length is the section's average (for a course that publishes no others). */
  approx?: boolean
  section: string
  paid: boolean
  /** Planner hours of the course that this lecture covers. */
  from: number
  to: number
  url: string
  /** YouTube video id, when known. */
  yt?: string
  /** YouTube playlist and place in it (from 0), used when the video id is not known. */
  list?: string
  index?: number
  /** YouTube is known not to play it on other sites, and why. */
  blocked?: Blocked
}

const NESO_CN = 'https://www.nesoacademy.org/cs/06-computer-networks'
const NESO_OS = 'https://www.nesoacademy.org/cs/03-operating-system'
const UDEMY_DSA = 'https://www.udemy.com/course/datastructurescncpp/'
const YT_CN = 'PLBlnK6fEyqRgMCUAG0XRw78UA8qnv6jEx'
const YT_OS = 'PLBlnK6fEyqRiVhbXDGLXDk_OQAeuVcp2O'
const YT_EF_ANALOG = 'PLgwJf8NK-2e7uyUYrpgUUQowmRuKxRdwp'
const YT_EF_DIGITAL = 'PLgwJf8NK-2e5PngHbdEadEun5XPvnn00N'
const YT_ABDUL_BARI = 'PLDN4rrl48XKpZkf03iYFl-O29szjTrs_O'
const YT_GATE_SMASHERS_SE = 'PLxCzCOWd7aiEed7SKZBnC6ypFDWYLRvB2'
const YT_UNACADEMY_OS = 'PLG9aCp4uE-s17rFjWM8KchGlffXgOzzVP'
const EF_ANALOG_COUNT = 98

/** [first lecture number, name] of each chapter or section. */
type Parts = [number, string][]
const chapters = (parts: Parts): Parts => parts.map(([n, name], i) => [n, `Chapter ${i + 1}: ${name}`])
const PARTS: Record<string, Parts> = {
  cn_full: chapters([[1, 'Introduction to Computer Networks'], [34, 'Data Link Layer'], [98, 'Logical Addressing & Subnetting'], [131, 'Network Layer Protocols'],
    [159, 'Routing Protocols'], [193, 'NAT & IPv6'], [203, 'Transport Layer'], [234, 'Application Layer & Security']]),
  os_full: chapters([[1, 'Introduction and Basics'], [6, 'OS Structures'], [16, 'Processes'], [31, 'Threads'], [36, 'CPU Scheduling'], [56, 'Process Synchronization'],
    [72, 'Deadlocks'], [93, 'Main Memory'], [120, 'Virtual Memory'], [149, 'File Systems'], [169, 'File System Implementation'], [185, 'Mass Storage Structure']]),
  adc_ef: [[1, 'Communication systems and modulation'], [5, 'Baseband and passband signals'], [6, 'Amplitude modulation'], [9, 'AM power and efficiency'],
    [11, 'AM modulators, detectors and DSB-SC'], [28, 'SSB-SC and VSB'], [48, 'Angle modulation: FM and PM'], [53, "Carson's rule, narrowband and wideband FM"],
    [59, 'FM generation, demodulation and PLL'], [76, 'Noise, receivers and SNR'], [99, 'Digital communication: introduction'], [107, 'ASK, FSK, PSK and QPSK'],
    [115, 'MFSK, QAM and the matched filter'], [118, 'Sampling'], [128, 'Quantization and SQNR'], [134, 'PCM and companding'], [145, 'DPCM and delta modulation'],
    [152, 'Adaptive delta modulation and TDM'], [161, 'Line coding and pulse shaping'], [171, 'Information and entropy'], [175, 'Source coding and channel capacity'],
    [185, 'Probability and random variables'], [192, 'Error-control codes and spread spectrum']],
}

const TEACHERS: Record<string, string> = {
  se_nptel: 'Prof. Rajib Mall, NPTEL',
  se: 'Gate Smashers',
  cn_full: 'Neso Academy, Prabhu Subramanian',
  os_full: 'Neso Academy, Jaison Joshy',
  os_gate: 'Unacademy, Vishvadeep Gothi',
  adc_ef: 'Engineering Funda, Hitesh Dholakiya',
  adc: 'Gate Academy, Saket Verma',
  ab_dsa_algo: 'Abdul Bari, Udemy and YouTube',
  ab_yt_only: 'Abdul Bari, YouTube',
  striver: 'take U forward',
}
export const teacherOf = (courseId: string): string => TEACHERS[courseId] ?? ''

function sectionOf(courseId: string, n: number): string {
  if (courseId === 'se_nptel') return `Week ${Math.ceil(n / 5)}`
  const parts = PARTS[courseId]
  if (!parts) return 'All lectures'
  let name = parts[0][1]
  for (const [first, title] of parts) if (n >= first) name = title
  return name
}

/** Where lecture i (from 0) of a course plays, when its video id is not known. */
function playlistPlace(courseId: string, i: number, courseUrl: string): { list: string; index: number } | undefined {
  if (courseId === 'cn_full') return { list: YT_CN, index: i }
  if (courseId === 'os_full') return { list: YT_OS, index: i }
  if (courseId === 'adc_ef') return i < EF_ANALOG_COUNT ? { list: YT_EF_ANALOG, index: i } : { list: YT_EF_DIGITAL, index: i - EF_ANALOG_COUNT }
  if (courseId === 'se') return { list: YT_GATE_SMASHERS_SE, index: i }
  if (courseId === 'os_gate') return { list: YT_UNACADEMY_OS, index: i }
  const list = /[?&]list=([\w-]+)/.exec(courseUrl)?.[1]
  return list ? { list, index: i } : undefined
}

/** Neso's later chapters are sold as Neso Fuel. */
const PAID_FROM: Record<string, { first: number; page: string }> = { cn_full: { first: 131, page: NESO_CN }, os_full: { first: 72, page: NESO_OS } }

const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`
const listUrl = (list: string) => `https://www.youtube.com/playlist?list=${list}`

/** Where a lecture plays: its own video when that is known, else its place in the playlist. */
const known = (yt: string | undefined, list: string, index: number): Pick<CourseLecture, 'url' | 'yt' | 'list' | 'index' | 'blocked'> =>
  yt ? { url: watchUrl(yt), yt, blocked: blockedVideo(yt) } : { url: listUrl(list), list, index }

/** Abdul Bari's YouTube lectures, each an equal share of [start, start + hours] (the planner numbers them that way). */
function abdulBariYoutube(start: number, hours: number, count: number): CourseLecture[] {
  const all = AB_YT_UNITS.flatMap(([unit, videos]) => videos.map(([title, min]) => ({ unit, title, min })))
  const n = Math.max(1, Math.min(count, all.length))
  return all.slice(0, n).map((v, i) => ({
    ...known(videoId('abdul_bari', i), YT_ABDUL_BARI, i),
    id: `Y${i + 1}`, title: v.title, sec: v.min * 60, section: `YouTube: ${v.unit}`, paid: false,
    from: start + (hours * i) / n, to: start + (hours * (i + 1)) / n,
  }))
}

/**
 * Which DAA syllabus unit each lecture of Abdul Bari's course teaches (approved by the owner, 23 Dec 2026). Lectures on
 * neither list are outside the syllabus.
 */
const DAA_UDEMY_UNIT: Record<number, number> = { 4: 1, 5: 1, 20: 2, 23: 1, 24: 1, 25: 2, 26: 3, 27: 3, 28: 4 }
const DAA_YOUTUBE_UNIT: [unit: number, from: number, to: number][] = [
  [1, 1, 16], [3, 17, 17], [2, 18, 18], [1, 19, 29], [2, 30, 38], [3, 39, 60], [4, 63, 71], [5, 72, 73], [1, 78, 78], [3, 80, 80], [1, 82, 82], [2, 84, 84],
]
export function daaUnitOf(lectureId: string): number | undefined {
  const m = /^(U|Y)(\d+)/.exec(lectureId)
  if (!m) return undefined
  const n = Number(m[2])
  return m[1] === 'U' ? DAA_UDEMY_UNIT[n] : DAA_YOUTUBE_UNIT.find(([, a, b]) => n >= a && n <= b)?.[0]
}

/** Udemy sections 1-22 (23-28 too when the plan includes them) with each lecture's real length, then the YouTube playlist. */
function abdulBari(p: any): CourseLecture[] {
  // Numbered through the whole course, as Udemy does.
  const before = AB_UDEMY.map((_, i) => AB_UDEMY.slice(0, i).reduce((n, [, l]) => n + l.length, 0))
  const places = udemyPlaces(!!p.abSkipBasics, !!p.abOverlap)
  const part1 = places.map(({ section, at, from, to }): CourseLecture => {
    const [name, lectures] = AB_UDEMY[section - 1]
    const [title, sec, id] = lectures[at - 1]
    return { id: `U${section}-${id ?? at}`, title: `${before[section - 1] + at}. ${title}`, sec, section: `Udemy ${section}. ${name}`, paid: true, from, to, url: UDEMY_DSA }
  })
  const hours = places[places.length - 1].to
  return [...part1, ...abdulBariYoutube(hours, Math.max(0.1, p.hrs - hours), Math.max(1, p.lecs - places.length))]
}

/**
 * The lectures of a course (`p` as the planner uses it, with its choices applied), or null when the planner holds no
 * lecture list for it. `data` is its titles, minutes and video ids; `spanOf` the planner hours of each.
 */
export function courseLectures(
  p: any,
  data: { t: string[]; m: number[]; u?: string[] } | undefined,
  spanOf: (i: number) => number[],
  clean: (title: string) => string,
): CourseLecture[] | null {
  if (p.id === 'ab_dsa_algo') return abdulBari(p)
  if (p.id === 'ab_yt_only') return abdulBariYoutube(0, p.hrs, p.lecs)
  if (!data) return null
  const paid = PAID_FROM[p.id]
  return data.t.map((raw, i) => {
    const [from, to] = spanOf(i)
    const isPaid = !!paid && i + 1 >= paid.first
    const yt = data.u?.[i] || (isPaid ? undefined : videoId(p.id, i))
    const place = isPaid || yt ? undefined : playlistPlace(p.id, i, p.url || '')
    return {
      id: `L${i + 1}`, title: `${i + 1}. ${clean(raw)}`, sec: Math.round(data.m[i] * 60), section: sectionOf(p.id, i + 1), paid: isPaid, from, to,
      url: isPaid ? paid.page : yt ? watchUrl(yt) : place ? listUrl(place.list) : p.url || '',
      yt: isPaid ? undefined : yt, ...(yt && !isPaid ? { blocked: blockedVideo(yt) } : {}), ...place,
    }
  })
}

/** The YouTube playlists whose lectures `npm run videos` looks up, with the first and last lecture that plays from each. */
export const VIDEO_LISTS: { course: string; list: string; from: number; count?: number }[] = [
  { course: 'adc_ef', list: YT_EF_ANALOG, from: 0, count: EF_ANALOG_COUNT },
  { course: 'adc_ef', list: YT_EF_DIGITAL, from: EF_ANALOG_COUNT },
  { course: 'cn_full', list: YT_CN, from: 0, count: PAID_FROM.cn_full.first - 1 },
  { course: 'os_full', list: YT_OS, from: 0, count: PAID_FROM.os_full.first - 1 },
  { course: 'os_gate', list: YT_UNACADEMY_OS, from: 0 },
  { course: 'se', list: YT_GATE_SMASHERS_SE, from: 0 },
  { course: 'striver', list: 'PLgUwDviBIf0oF6QL8m22w1hIDC1vJ_BHz', from: 0 },
  { course: 'abdul_bari', list: YT_ABDUL_BARI, from: 0 },
]
