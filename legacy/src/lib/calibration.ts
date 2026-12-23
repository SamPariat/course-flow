/**
 * Workload calibration: comparing planned time with the actual time recorded for finished work.
 * A sample is a finished plan task with timed or logged sessions, planned with the estimate and pace in force now
 * (tasks planned before the last change of either are left out, so an approved change is never applied twice).
 * Suggestions are only suggestions: nothing changes until you approve one, and earlier estimates stay in the history.
 */
import type { ActivityKind, AppData, ID } from '../types/models'
import { buildIndex, topicName } from './derive'
import { topicEstimate } from './workload'

export interface CalibrationRow {
  /** 'kind:<kind>' or 'topic:<id>' */
  key: string
  kind: ActivityKind
  topicId?: ID
  title: string
  samples: number
  /** Planned minutes of the samples, and the actual minutes recorded for them. */
  plannedMin: number
  actualMin: number
  /** actual / planned */
  ratio: number
  /** A kind: the planning pace now and the one suggested. A topic: its reading estimate now and the one suggested. */
  current: number
  suggested: number
  /** Enough samples, at least 20% off, and not dismissed since. */
  suggest: boolean
}

export const MIN_KIND_SAMPLES = 3
export const MIN_TOPIC_SAMPLES = 2
const THRESHOLD = 0.2
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5)
const round2 = (n: number) => Math.round(n * 100) / 100

export function calibration(data: Pick<AppData, 'sessions' | 'planTasks' | 'calibration' | 'topicMeta' | 'syllabi'>): { kinds: CalibrationRow[]; topics: CalibrationRow[] } {
  const actualByTask = new Map<ID, number>()
  for (const s of data.sessions) if (s.taskId) actualByTask.set(s.taskId, (actualByTask.get(s.taskId) ?? 0) + s.minutes)
  const paceSince = (k: ActivityKind) => data.calibration[k]?.history.at(-1)?.at ?? ''
  const done = data.planTasks.filter((t) => t.status === 'done' && t.estimateMin > 0 && (actualByTask.get(t.id) ?? 0) > 0 && t.createdAt >= paceSince(t.kind))

  const kinds: CalibrationRow[] = []
  const byKind = new Map<ActivityKind, { plan: number; act: number; n: number }>()
  for (const t of done) {
    const v = byKind.get(t.kind) ?? { plan: 0, act: 0, n: 0 }
    v.plan += t.estimateMin
    v.act += actualByTask.get(t.id)!
    v.n += 1
    byKind.set(t.kind, v)
  }
  for (const [kind, v] of byKind) {
    const cal = data.calibration[kind]
    const current = cal?.factor ?? 1
    const ratio = v.act / v.plan
    const dismissed = cal?.dismissed && cal.dismissed.at >= paceSince(kind) && cal.dismissed.samples >= v.n
    kinds.push({
      key: `kind:${kind}`, kind, title: kind, samples: v.n, plannedMin: v.plan, actualMin: v.act, ratio, current, suggested: round2(current * ratio),
      suggest: v.n >= MIN_KIND_SAMPLES && Math.abs(ratio - 1) >= THRESHOLD && !dismissed,
    })
  }
  const offered = new Map(kinds.filter((k) => k.suggest).map((k) => [k.kind, k.ratio]))

  // Topics: reading of one topic, compared with how reading goes overall when a new pace is on offer
  // (so a topic is only singled out when it differs from your general pace).
  const idx = buildIndex(data.syllabi)
  const topics: CalibrationRow[] = []
  const byTopic = new Map<ID, { plan: number; act: number; n: number }>()
  for (const t of done) {
    if (t.kind !== 'reading' || !t.topicId || t.itemKey !== `topic:${t.topicId}`) continue
    const since = data.topicMeta[t.topicId]?.estimates.at(-1)?.at ?? ''
    if (t.createdAt < since) continue
    const v = byTopic.get(t.topicId) ?? { plan: 0, act: 0, n: 0 }
    v.plan += t.estimateMin
    v.act += actualByTask.get(t.id)!
    v.n += 1
    byTopic.set(t.topicId, v)
  }
  for (const [topicId, v] of byTopic) {
    const e = idx.byTopic.get(topicId)
    if (!e) continue
    const meta = data.topicMeta[topicId]
    const current = topicEstimate(meta, e.topic)
    const ratio = v.act / v.plan / (offered.get('reading') ?? 1)
    const suggested = round5(current * ratio)
    const since = meta?.estimates.at(-1)?.at ?? ''
    const dismissed = meta?.calibrationDismissed && meta.calibrationDismissed.at >= since && meta.calibrationDismissed.samples >= v.n
    topics.push({
      key: `topic:${topicId}`, kind: 'reading', topicId, title: topicName(e.topic), samples: v.n, plannedMin: v.plan, actualMin: v.act, ratio, current, suggested,
      suggest: v.n >= MIN_TOPIC_SAMPLES && Math.abs(ratio - 1) >= THRESHOLD && suggested !== current && !dismissed,
    })
  }
  return {
    kinds: kinds.sort((a, b) => b.samples - a.samples),
    topics: topics.sort((a, b) => Math.abs(b.ratio - 1) - Math.abs(a.ratio - 1)),
  }
}
