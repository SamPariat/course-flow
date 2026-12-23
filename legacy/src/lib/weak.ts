/**
 * The next things worth studying, from what you have recorded: questions whose latest answer was wrong,
 * recall points you missed in lectures, and units you passed over (nothing done, though a later unit is started).
 */
import type { AppData, ID, SubjectId } from '../types/models'
import { buildIndex } from './derive'
import { lastAttemptByQuestion } from './questions'
import { plural } from './text'

export type WeakInput = Pick<AppData, 'syllabi' | 'questions' | 'attempts' | 'progress' | 'classroom' | 'resources'>

export interface WeakSpot {
  subjectId: SubjectId
  unitId: ID
  unitLabel: string
  /** The topic in the unit with the most trouble, or its first unstarted one. */
  topicId?: ID
  reasons: string[]
  score: number
}

const WRONG = 3
const MISSED = 2
const PASSED = 4

export function weakSpots(data: WeakInput, limit = 3): WeakSpot[] {
  const idx = buildIndex(data.syllabi)
  const wrong = new Map<ID, number>()
  const missed = new Map<ID, number>()
  const byTopic = new Map<ID, number>()
  const touched = new Set<ID>()
  const bump = (m: Map<ID, number>, k: ID, n = 1) => m.set(k, (m.get(k) ?? 0) + n)

  const last = lastAttemptByQuestion(data.attempts)
  for (const q of data.questions) {
    const a = last.get(q.id)
    const e = a && q.topicId ? idx.byTopic.get(q.topicId) : undefined
    if (!e) continue
    touched.add(e.unit.id)
    if (a!.result === 'incorrect') {
      bump(wrong, e.unit.id)
      bump(byTopic, e.topic.id, WRONG)
    }
  }

  const videos = new Map(data.resources.flatMap((r) => (r.videos ?? []).map((v) => [`${r.id}:${v.id}`, v])))
  for (const [key, lecture] of Object.entries(data.classroom)) {
    const n = lecture.checkpoints.filter((c) => c.lastResult === 'missed').length
    const video = videos.get(key)
    const topic = video?.topicIds?.map((t) => idx.byTopic.get(t)).find(Boolean)
    const unitId = topic?.unit.id ?? (video?.unitId && idx.units.has(video.unitId) ? video.unitId : undefined)
    if (!n || !unitId) continue
    bump(missed, unitId, n)
    if (topic) bump(byTopic, topic.topic.id, MISSED * n)
  }

  const spots: WeakSpot[] = []
  for (const list of idx.bySubject.values()) {
    const units = [...new Map(list.map((e) => [e.unit.id, e.unit])).values()]
    const started = units.map((u) => touched.has(u.id) || u.topics.some((t) => { const p = data.progress[t.id]; return !!p && p.status !== 'not-started' }))
    const lastDone = units.reduce((at, u, i) => (u.topics.some((t) => data.progress[t.id]?.status === 'completed') ? i : at), -1)
    units.forEach((u, i) => {
      const w = wrong.get(u.id) ?? 0
      const m = missed.get(u.id) ?? 0
      const passed = !started[i] && i < lastDone && u.topics.length > 0
      if (!w && !m && !passed) return
      const worst = [...u.topics].sort((a, b) => (byTopic.get(b.id) ?? 0) - (byTopic.get(a.id) ?? 0))[0]
      spots.push({
        subjectId: list[0].subjectId,
        unitId: u.id,
        unitLabel: `${u.label}${u.title ? `: ${u.title}` : ''}`,
        topicId: worst?.id,
        reasons: [
          ...(w ? [`${plural(w, 'question')} answered wrong`] : []),
          ...(m ? [`${plural(m, 'recall point')} missed`] : []),
          ...(passed ? ['passed over: not started, but later units are'] : []),
        ],
        score: w * WRONG + m * MISSED + (passed ? PASSED : 0),
      })
    })
  }
  return spots.sort((a, b) => b.score - a.score).slice(0, limit)
}
