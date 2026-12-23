/** Your notes from lectures and topics, gathered in the order of the courses. */
import type { AppData, Resource } from '../types/models'
import { lectureName } from './classroom'
import { buildIndex, topicLabel, unitDisplay } from './derive'
import { fmtClock } from './duration'

export interface NoteGroup {
  key: string
  title: string
  context: string
  subjectId: string
  to: string
  lecture?: { resId: string; videoId: string }
  notes: { id: string; text: string; sec?: number }[]
}

export function allNotes(d: AppData, lists: Resource[]): NoteGroup[] {
  const out: NoteGroup[] = []
  const used = new Set<string>()
  for (const r of lists) {
    for (const v of r.videos ?? []) {
      const k = `${r.id}:${v.id}`
      const l = d.classroom[k]
      if (!l?.notes.length) continue
      used.add(k)
      out.push({
        key: k, title: lectureName(v.title).name, context: [r.title, v.section].filter((x) => x && x !== 'All lectures').join(', '), subjectId: r.subjectId,
        to: `/classroom?r=${encodeURIComponent(r.id)}&v=${encodeURIComponent(v.id)}`, lecture: { resId: r.id, videoId: v.id }, notes: l.notes.map((n) => ({ id: n.id, text: n.text, sec: n.sec })),
      })
    }
  }
  // Notes of a course you no longer have on: still yours, so still listed.
  for (const [k, l] of Object.entries(d.classroom)) {
    if (used.has(k) || !l.notes.length) continue
    out.push({ key: k, title: `Lecture ${l.videoId}`, context: 'From a course or playlist that is not on your list now', subjectId: '', to: '/course-planner', notes: l.notes.map((n) => ({ id: n.id, text: n.text })) })
  }
  const index = buildIndex(d.syllabi)
  for (const [topicId, e] of index.byTopic) {
    const n = d.notes[topicId]
    if (n?.text.trim()) {
      const subject = d.subjects.find((s) => s.id === e.subjectId)
      out.push({ key: `t-${topicId}`, title: topicLabel(e.topic), context: `${subject?.name ?? ''}, ${unitDisplay(e.unit)}`, subjectId: e.subjectId, to: `/topics/${encodeURIComponent(topicId)}?notes=1`, notes: [{ id: topicId, text: n.text }] })
    }
  }
  return out
}

export const countNotes = (d: AppData): number =>
  Object.values(d.classroom).reduce((n, l) => n + l.notes.length, 0) + Object.values(d.notes).filter((n) => n.text.trim()).length

export function notesAsMarkdown(groups: NoteGroup[]): string {
  return `# My notes\n\n${groups.map((g) => `## ${g.title}\n\n${g.context}\n\n${g.notes.map((n) => (n.sec === undefined ? n.text : `- ${fmtClock(n.sec)} ${n.text.replace(/\n/g, '\n  ')}`)).join('\n')}\n`).join('\n')}`
}
