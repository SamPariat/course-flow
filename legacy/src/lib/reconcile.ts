import type { Subtopic, Topic, Unit } from '../types/models'
import { uid } from './id'
import { norm } from './text'

/**
 * When a syllabus is replaced, items that exist in both versions (same unit label,
 * same topic or subtopic title) keep their old ids, so progress, notes, study material,
 * questions and resources stay attached to them. Nothing is renamed or merged.
 */
export function reconcileIds(oldUnits: Unit[] | undefined, next: Unit[]): Unit[] {
  if (!oldUnits?.length) return next
  const usedU = new Set<string>()
  const usedT = new Set<string>()
  const oldTopics = oldUnits.flatMap((u) => u.topics.map((t) => ({ unitId: u.id, t })))

  const matched = next.map((u) => {
    const ou =
      oldUnits.find((o) => !usedU.has(o.id) && norm(o.label) === norm(u.label) && norm(o.title) === norm(u.title)) ??
      oldUnits.find((o) => !usedU.has(o.id) && norm(o.label) === norm(u.label))
    if (ou) usedU.add(ou.id)
    const topics = u.topics.map((t) => {
      const key = norm(t.title)
      const cands = oldTopics.filter((x) => !usedT.has(x.t.id) && norm(x.t.title) === key)
      const ot =
        cands.find((x) => x.unitId === ou?.id && (x.t.group ?? '') === (t.group ?? '')) ??
        cands.find((x) => x.unitId === ou?.id) ??
        (cands.length === 1 ? cands[0] : undefined)
      if (!ot) return { topic: t, reused: false }
      usedT.add(ot.t.id)
      const usedS = new Set<string>()
      const subtopics: Subtopic[] = t.subtopics.map((s) => {
        const os = ot.t.subtopics.find((o) => !usedS.has(o.id) && norm(o.title) === norm(s.title))
        if (!os) return s
        usedS.add(os.id)
        return { ...s, id: os.id }
      })
      return { topic: { ...t, id: ot.t.id, subtopics } as Topic, reused: true }
    })
    return { unit: u, id: ou?.id, topics }
  })

  // A new item must not end up with an id that was just handed to a matched item.
  const taken = new Set<string>([...usedU, ...usedT])
  return matched.map(({ unit, id, topics }) => ({
    ...unit,
    id: id ?? (taken.has(unit.id) ? uid('u-') : unit.id),
    topics: topics.map(({ topic, reused }) => (reused || !taken.has(topic.id) ? topic : { ...topic, id: uid('t-') })),
  }))
}
