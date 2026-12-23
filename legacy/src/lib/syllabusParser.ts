import type { SyllabusDraft, Topic, Unit } from '../types/models'
import { uid } from './id'

/**
 * Turns syllabus text into units, topics and subtopics for review before import.
 * It never rewords: every title is a piece of the original text. Lines it cannot place are
 * listed as skipped (with the reason) instead of being dropped or guessed at.
 */

export type ParseMode = 'lines' | 'paragraph'

const UNIT_RE = /^\s*((?:unit|module|chapter|part|block)\s*[-–—:]?\s*(?:\d+|[ivxlcdm]+)\b)\s*[-–—:.)]*\s*(.*)$/i
const STOP_RE = /^\s*(text\s*books?|reference\s*books?|references|suggested\s*readings?|recommended\s*(?:books|readings)|course\s*outcomes?|co[-\s]?po|lab(?:oratory)?\s*(?:plan|experiments)|list\s+of\s+experiments|evaluation\s*scheme|assessment)\b/i
const NUM_RE = /^\s*((?:\d+\.)*\d+)[.)]?\s+(.+)$/
const BULLET_RE = /^(\s*)([-*•●▪◦‣]|\([a-z0-9]{1,3}\)|[a-z]\))\s+(.+)$/i
const HOURS_RE = /\s*[[(]\s*(\d+\s*(?:hrs?|hours?|lectures?|L))\s*[\])]\s*$/i

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[.;,]+$/, '').trim()

function newTopic(title: string, src: string, extra: Partial<Topic> = {}): Topic {
  return { id: uid('t-'), title: clean(title), subtopics: [], origin: 'syllabus', source: { text: clean(src) }, ...extra }
}

/** Split at commas and semicolons that are not inside brackets. */
export function splitTopLevel(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++
    if ((ch === ')' || ch === ']') && depth > 0) depth--
    if ((ch === ',' || ch === ';') && depth === 0) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((x) => clean(x).replace(/^and\s+/i, '')).filter(Boolean)
}

/**
 * Finds a dash that introduces a list. "Strong" dashes (an en or em dash, or a hyphen with spaces on both sides)
 * can start a group heading; a "weak" one ("Switching- Circuit …") only splits an item into topic and subtopic.
 * A hyphen inside a word ("Two-Layer") never splits, nor does one followed by a lowercase word ("Stop-and- wait").
 */
function dashSplit(s: string, allowWeak = true): [string, string, boolean] | null {
  const strong = /^(.{2,70}?)\s*(?:[–—]|\s-\s)\s*(.+)$/.exec(s)
  if (strong) return [clean(strong[1]), strong[2], true]
  if (!allowWeak) return null
  const weak = /^(.{2,70}?[A-Za-z)])-\s+([A-Z0-9].*)$/.exec(s)
  if (weak) return [clean(weak[1]), weak[2], false]
  return null
}

/** Items of a list: split at top-level commas; a list with no commas but several strong dashes is split at the dashes. */
function listItems(s: string): string[] {
  const items = splitTopLevel(s)
  if (items.length === 1 && /\s[–—]\s/.test(s)) return s.split(/\s[–—]\s/).map(clean).filter(Boolean)
  return items
}

function paragraphTopics(text: string): Topic[] {
  const topics: Topic[] = []
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z])/)
  let group: string | undefined
  const sub = (title: string, src: string) => ({ id: uid('s-'), title: clean(title), origin: 'syllabus' as const, source: { text: src } })
  for (const raw of sentences) {
    const sentence = clean(raw)
    if (!sentence) continue
    let rest = sentence
    const colon = /^([^:]{2,70}?):\s+(.+)$/.exec(sentence)
    if (colon) {
      group = clean(colon[1])
      rest = colon[2]
    }
    // A strong dash at the start of the (rest of the) sentence names the group for this list.
    const head = dashSplit(rest, false)
    if (head && !head[0].includes(',') && listItems(head[1]).length > 1) {
      group = head[0]
      rest = head[1]
    } else if (head && !head[0].includes(',')) {
      topics.push(newTopic(head[0], sentence, { group, subtopics: listItems(head[1]).map((t) => sub(t, sentence)) }))
      continue
    }
    for (const item of listItems(rest)) {
      const inner = dashSplit(item)
      if (inner && !inner[0].includes(',') && inner[1].length < 80) topics.push(newTopic(inner[0], sentence, { group, subtopics: [sub(inner[1], sentence)] }))
      else topics.push(newTopic(item, sentence, { group }))
    }
  }
  return topics
}

export function detectMode(text: string): ParseMode {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !UNIT_RE.test(l))
  if (!lines.length) return 'lines'
  const listy = lines.filter((l) => NUM_RE.test(l) || BULLET_RE.test(l)).length
  const long = lines.filter((l) => l.length > 90 || (l.match(/,/g)?.length ?? 0) >= 3).length
  return listy >= lines.length / 2 || long < lines.length / 3 ? 'lines' : 'paragraph'
}

export function parseSyllabusText(text: string, mode: ParseMode): SyllabusDraft {
  const draft: SyllabusDraft = { units: [], skipped: [], notes: [] }
  const lines = text.replace(/\r/g, '').split('\n')
  let unit: Unit | null = null
  let stopped = false
  let buffer: string[] = []
  const hasUnits = lines.some((l) => UNIT_RE.test(l))
  let topicIndent = 0

  const flushParagraph = () => {
    if (unit && buffer.length) {
      let joined = buffer.join(' ')
      const h = HOURS_RE.exec(joined)
      if (h) {
        unit.hours = h[1]
        joined = joined.replace(HOURS_RE, '')
      }
      unit.topics.push(...paragraphTopics(joined))
    }
    buffer = []
  }

  if (!hasUnits) {
    unit = { id: uid('u-'), label: 'Unit 1', title: '', topics: [], origin: 'syllabus', flags: ['The text has no “Unit” headings, so everything was put in one unit. Use the editor to split it.'] }
    draft.units.push(unit)
  }

  for (const rawLine of lines) {
    const line = rawLine.replace(/\t/g, '    ')
    if (!line.trim()) continue
    const um = UNIT_RE.exec(line)
    if (um) {
      flushParagraph()
      stopped = false
      let title = um[2] ?? ''
      let hours: string | undefined
      const h = HOURS_RE.exec(title)
      if (h) {
        hours = h[1]
        title = title.replace(HOURS_RE, '')
      }
      unit = { id: uid('u-'), label: clean(um[1]).replace(/[-–—:]\s*$/, ''), title: clean(title), hours, topics: [], origin: 'syllabus', source: { text: line.trim() } }
      draft.units.push(unit)
      continue
    }
    if (STOP_RE.test(line)) {
      flushParagraph()
      stopped = true
      draft.skipped.push({ text: line.trim(), reason: 'Readings, outcomes or similar: not course content' })
      continue
    }
    if (stopped || !unit) {
      draft.skipped.push({ text: line.trim(), reason: stopped ? 'Part of readings, outcomes or similar' : 'Before the first unit' })
      continue
    }
    if (mode === 'paragraph') {
      buffer.push(line.trim())
      continue
    }
    // lines mode
    const hoursOnly = /^\s*[[(]?\s*(\d+\s*(?:hrs?|hours?|lectures?))\s*[\])]?\s*$/i.exec(line)
    if (hoursOnly) {
      unit.hours = hoursOnly[1]
      continue
    }
    const nm = NUM_RE.exec(line)
    if (nm) {
      const depth = nm[1].split('.').length
      const last = unit.topics[unit.topics.length - 1]
      if (depth >= 3 && last) last.subtopics.push({ id: uid('s-'), title: clean(nm[2]), origin: 'syllabus', source: { text: line.trim() } })
      else unit.topics.push(newTopic(nm[2], line, { number: depth >= 2 ? nm[1] : undefined }))
      continue
    }
    const bm = BULLET_RE.exec(line)
    if (bm) {
      const indent = bm[1].length
      const last = unit.topics[unit.topics.length - 1]
      const sub = last && (indent > topicIndent + 1 || bm[2] === '◦' || bm[2] === '‣')
      if (sub) last.subtopics.push({ id: uid('s-'), title: clean(bm[3]), origin: 'syllabus', source: { text: line.trim() } })
      else {
        topicIndent = indent
        unit.topics.push(newTopic(bm[3], line))
      }
      continue
    }
    const h = HOURS_RE.exec(line)
    const textLine = h ? line.replace(HOURS_RE, '') : line
    if (h) unit.hours = h[1]
    if (clean(textLine)) unit.topics.push(newTopic(textLine, line))
  }
  flushParagraph()

  if (mode === 'paragraph') draft.notes.push('Topics were split from paragraphs at full stops and commas; headings before a colon or a dash became group labels. Check the result against your syllabus before importing.')
  for (const u of draft.units) if (!u.topics.length) (u.flags ??= []).push('No topics were found under this unit.')
  return draft
}

interface JsonTopic { title?: unknown; number?: unknown; group?: unknown; subtopics?: unknown }
interface JsonUnit { label?: unknown; title?: unknown; hours?: unknown; topics?: unknown }

/** Accepts { units: [...] } or a bare array of units. See the import page for the format. */
export function parseSyllabusJson(text: string): SyllabusDraft {
  const data = JSON.parse(text) as unknown
  const units = (Array.isArray(data) ? data : (data as { units?: unknown })?.units) as JsonUnit[] | undefined
  if (!Array.isArray(units)) throw new Error('Expected an object with a "units" array, or an array of units.')
  const draft: SyllabusDraft = { units: [], skipped: [], notes: [] }
  units.forEach((u, i) => {
    const topics = Array.isArray(u.topics) ? (u.topics as (JsonTopic | string)[]) : []
    draft.units.push({
      id: uid('u-'),
      label: typeof u.label === 'string' && u.label.trim() ? u.label.trim() : `Unit ${i + 1}`,
      title: typeof u.title === 'string' ? u.title.trim() : '',
      hours: typeof u.hours === 'string' ? u.hours : undefined,
      origin: 'syllabus',
      topics: topics
        .map((t) => (typeof t === 'string' ? { title: t } : t))
        .filter((t) => typeof t.title === 'string' && t.title.trim())
        .map((t) => ({
          id: uid('t-'),
          title: String(t.title).trim(),
          number: typeof t.number === 'string' ? t.number : undefined,
          group: typeof t.group === 'string' ? t.group : undefined,
          origin: 'syllabus' as const,
          subtopics: (Array.isArray(t.subtopics) ? t.subtopics : [])
            .filter((s): s is string => typeof s === 'string' && !!s.trim())
            .map((s) => ({ id: uid('s-'), title: s.trim(), origin: 'syllabus' as const })),
        })),
    })
  })
  return draft
}

export const JSON_EXAMPLE = `{
  "units": [
    {
      "label": "Unit 1",
      "title": "Unit title as printed",
      "topics": [
        { "number": "1.1", "title": "Topic as printed", "subtopics": ["Subtopic as printed"] }
      ]
    }
  ]
}`
