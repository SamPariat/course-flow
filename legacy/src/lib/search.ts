import type { AppData, SubjectId } from '../types/models'
import { listSubjects, subjectById } from '../data/subjects'
import { buildIndex, topicContext, topicLabel, unitDisplay } from './derive'
import { norm, plainText, snippet } from './text'
import { questionTitle, TYPE_LABEL } from './questions'
import { diffDays, fmtDay, todayKey } from './dates'
import type { PlanStatus } from '../types/models'

const PLAN_STATUS: Record<PlanStatus, string> = { draft: 'Draft', active: 'Active', paused: 'Paused', completed: 'Completed', archived: 'Archived' }

export type HitKind = 'subject' | 'unit' | 'topic' | 'subtopic' | 'plan' | 'task' | 'calendar' | 'resource' | 'video' | 'content' | 'question' | 'note' | 'lecture' | 'homework' | 'section'

export const HIT_LABEL: Record<HitKind, string> = {
  subject: 'Subjects',
  unit: 'Units',
  topic: 'Topics',
  subtopic: 'Subtopics',
  plan: 'Study plans',
  task: 'Study tasks',
  calendar: 'Calendar',
  resource: 'Resources and playlists',
  video: 'Playlist videos',
  content: 'Study material',
  question: 'Questions',
  note: 'Your notes',
  lecture: 'Planner lectures',
  homework: 'Planner homework',
  section: 'Planner sections',
}
export const HIT_ORDER: HitKind[] = ['subject', 'unit', 'topic', 'subtopic', 'plan', 'task', 'calendar', 'resource', 'video', 'content', 'question', 'note', 'section', 'lecture', 'homework']

export interface Hit {
  kind: HitKind
  key: string
  title: string
  context?: string
  snippet?: string
  to: string
  subjectId?: SubjectId
  score: number
}

/** Text ready to match, kept per item. Items are never changed in place (an edit makes a new object). */
const ready = new WeakMap<object, string>()
function readyText(of: object, make: () => string): string {
  let s = ready.get(of)
  if (s === undefined) ready.set(of, (s = norm(make())))
  return s
}
const titles = new WeakMap<object, { title: string; t: string }>()

/** `t` and `body` are already normalised. */
function scoreOf(t: string, body: string, q: string, words: string[]): number {
  const hay = `${t} ${body}`
  for (const w of words) if (!hay.includes(w)) return 0
  if (t === q) return 100
  if (t.startsWith(q)) return 70
  if (t.includes(q)) return 50
  if (words.every((w) => t.includes(w))) return 30
  return 10
}

/** Something searchable that does not live in the app's own data, such as a Course Planner lecture. */
export interface SearchEntry {
  kind: 'lecture' | 'homework' | 'section'
  key: string
  title: string
  context: string
  body: string
  to: string
}

/** Searches what the owner has entered (syllabus items, study material, questions, resources, notes) and any extra entries. */
export function searchAll(data: AppData, query: string, extra: SearchEntry[] = []): Hit[] {
  const q = norm(query)
  if (!q) return []
  const words = q.split(' ').filter(Boolean)
  const hits: Hit[] = []
  const add = (h: Omit<Hit, 'score'>, body: string, scoreTitle = h.title) => {
    const s = scoreOf(norm(scoreTitle), norm(body), q, words)
    if (s) hits.push({ ...h, score: s })
  }
  const short = (id: SubjectId) => subjectById(id)?.short ?? ''
  const idx = buildIndex(data.syllabi)

  for (const s of listSubjects()) {
    add({ kind: 'subject', key: s.id, title: s.name, context: s.short, to: `/subjects/${s.id}`, subjectId: s.id }, `${s.short} ${data.syllabi[s.id]?.meta?.code ?? ''}`)
  }
  for (const [, u] of idx.units) {
    add({ kind: 'unit', key: u.unit.id, title: unitDisplay(u.unit), context: short(u.subjectId), to: `/subjects/${u.subjectId}?unit=${encodeURIComponent(u.unit.id)}`, subjectId: u.subjectId }, '')
  }
  for (const e of idx.topics) {
    add(
      { kind: 'topic', key: e.topic.id, title: topicLabel(e.topic), context: [short(e.subjectId), topicContext(e)].filter(Boolean).join(' · '), to: `/topics/${encodeURIComponent(e.topic.id)}`, subjectId: e.subjectId },
      e.topic.group ?? '',
    )
  }
  for (const st of idx.subtopics) {
    add(
      { kind: 'subtopic', key: st.subtopic.id, title: st.subtopic.title, context: `${short(st.subjectId)} · ${topicLabel(st.topic)}`, to: `/topics/${encodeURIComponent(st.topic.id)}`, subjectId: st.subjectId },
      '',
    )
  }
  for (const c of Object.values(data.content)) {
    const e = idx.byTopic.get(c.topicId)
    if (!e) continue
    const body = [
      c.objectives.join(' '),
      plainText(c.notes),
      c.definitions.map((d) => `${d.term} ${d.definition}`).join(' '),
      c.equations.map((x) => `${x.caption ?? ''} ${x.latex}`).join(' '),
      c.diagrams.map((d) => d.caption).join(' '),
      c.examples.map((x) => `${x.title ?? ''} ${plainText(x.body)}`).join(' '),
      c.solved.map((x) => `${plainText(x.problem)} ${plainText(x.solution)}`).join(' '),
    ].join(' ')
    add(
      { kind: 'content', key: `c-${c.topicId}`, title: topicLabel(e.topic), context: short(e.subjectId), snippet: snippet(body, words), to: `/topics/${encodeURIComponent(c.topicId)}`, subjectId: e.subjectId },
      body,
      '',
    )
  }
  for (const qn of data.questions) {
    let title = titles.get(qn)
    if (!title) {
      const text = questionTitle(qn, 120)
      titles.set(qn, (title = { title: text, t: norm(text) }))
    }
    const body = readyText(qn, () => plainText([qn.statement, qn.answer ?? '', qn.solution ?? '', qn.source ?? '', (qn.options ?? []).join(' '), TYPE_LABEL[qn.type], qn.previousYear?.year ?? '', qn.previousYear?.exam ?? ''].join(' ')))
    const score = scoreOf(title.t, body, q, words)
    if (!score) continue
    const t = idx.byTopic.get(qn.topicId ?? '')
    hits.push({ kind: 'question', key: qn.id, title: title.title, context: [short(qn.subjectId), t ? topicLabel(t.topic) : '', TYPE_LABEL[qn.type]].filter(Boolean).join(' · '), to: `/questions/${encodeURIComponent(qn.id)}`, subjectId: qn.subjectId, score })
  }
  for (const r of data.resources) {
    add(
      { kind: 'resource', key: r.id, title: r.title, context: short(r.subjectId), snippet: r.notes ? snippet(r.notes, words, 100) : undefined, to: `/classroom?view=library&focus=${encodeURIComponent(r.id)}`, subjectId: r.subjectId },
      `${r.notes ?? ''} ${r.url ?? ''} ${r.fileRef ?? ''} ${r.type}`,
    )
  }
  for (const r of data.resources) for (const v of r.videos ?? []) {
    add({ kind: 'video', key: `${r.id}:${v.id}`, title: v.title, context: [short(r.subjectId), r.title].filter(Boolean).join(' · '), to: `/classroom?view=library&focus=${encodeURIComponent(r.id)}`, subjectId: r.subjectId }, '')
  }
  const planName = new Map(data.plans.map((p) => [p.id, p.name]))
  for (const p of data.plans) {
    add({ kind: 'plan', key: p.id, title: p.name, context: `${PLAN_STATUS[p.status]} · ${fmtDay(p.currentStart)} – ${fmtDay(p.currentEnd)}`, to: `/planner/${encodeURIComponent(p.id)}` }, PLAN_STATUS[p.status])
    for (const b of p.breaks) {
      add({ kind: 'calendar', key: `b-${b.id}`, title: b.label || 'Planned break', context: `${p.name} · ${fmtDay(b.start)} – ${fmtDay(b.end)}`, to: `/planner/${encodeURIComponent(p.id)}?tab=month&date=${b.start}` }, 'break holiday')
    }
    for (const x of p.pauses) {
      add({ kind: 'calendar', key: `p-${x.id}`, title: x.reason ? `Paused: ${x.reason}` : 'Paused', context: `${p.name} · from ${fmtDay(x.start)}`, to: `/planner/${encodeURIComponent(p.id)}?tab=month&date=${x.start}` }, 'pause paused')
    }
  }
  // Tasks: the current schedule of each plan (and tasks outside plans), nearest to today first.
  const today = todayKey()
  const current = new Map(data.plans.map((p) => [p.id, p.versionId]))
  const tasks = data.planTasks.filter((t) => !t.planId || (current.get(t.planId) === t.versionId && data.plans.find((p) => p.id === t.planId)?.status !== 'archived'))
  for (const t of tasks) {
    const before = hits.length
    add({ kind: 'task', key: t.id, title: t.detail ? `${t.title}: ${t.detail}` : t.title, context: [t.planId ? planName.get(t.planId) : 'Outside plans', fmtDay(t.date), t.status === 'done' ? 'Done' : t.status === 'skipped' ? 'Skipped' : ''].filter(Boolean).join(' · '),
      to: t.planId ? `/planner/${encodeURIComponent(t.planId)}?tab=day&date=${t.date}` : `/planner/outside?date=${t.date}`, subjectId: t.subjectId }, t.notes ?? '')
    // Among equally good matches, open tasks closest to today rank first.
    if (hits.length > before) hits[hits.length - 1].score += (t.status === 'done' ? 0 : 2) - Math.min(1.9, Math.abs(diffDays(t.date, today)) / 30)
  }
  for (const [topicId, n] of Object.entries(data.notes)) {
    const e = idx.byTopic.get(topicId)
    if (!e) continue
    add(
      { kind: 'note', key: `n-${topicId}`, title: topicLabel(e.topic), context: short(e.subjectId), snippet: snippet(n.text, words), to: `/topics/${encodeURIComponent(topicId)}?notes=1`, subjectId: e.subjectId },
      n.text,
      '',
    )
  }
  for (const x of extra) {
    const score = scoreOf(norm(x.title), readyText(x, () => `${x.context} ${x.body}`), q, words)
    if (score) hits.push({ kind: x.kind, key: x.key, title: x.title, context: x.context, snippet: x.body ? snippet(x.body, words) : undefined, to: x.to, score })
  }
  return hits.sort((a, b) => HIT_ORDER.indexOf(a.kind) - HIT_ORDER.indexOf(b.kind) || b.score - a.score)
}

export function groupHits(hits: Hit[]): { kind: HitKind; hits: Hit[] }[] {
  const out: { kind: HitKind; hits: Hit[] }[] = []
  for (const k of HIT_ORDER) {
    const list = hits.filter((h) => h.kind === k).sort((a, b) => b.score - a.score)
    if (list.length) out.push({ kind: k, hits: list })
  }
  return out
}
