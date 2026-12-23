/**
 * The exam rescue plan: with the exam date, the hours available and what each unit is worth,
 * which topics to study deeply, which to skim and which to leave. Pure functions.
 *
 * Each step for a topic (leave it → skim → standard → deep) costs some minutes and buys some of the topic's worth.
 * Skimming buys the most per minute and going deeper less and less, so taking the best step per minute until the
 * time runs out is the fair way to split it.
 */
import { addDays } from './dates'

export type RescueLevel = 'deep' | 'standard' | 'skim' | 'skip'

export interface RescueTopic {
  id: string
  title: string
  unitId: string
  unitTitle: string
  /** Normal study time for the topic. */
  minutes: number
  done: boolean
  /** 0 low, 1 normal, 2 high. */
  priority: number
  /** You last answered one of its questions wrong. */
  weak: boolean
}

export interface RescueInput {
  topics: RescueTopic[]
  /** What each unit is worth in the exam. A unit with no figure counts as an average one; 0 means it is not examined. */
  unitMarks: Record<string, number>
  today: string
  examDate: string
  minutesPerDay: number
}

export interface PlannedTopic extends RescueTopic { level: RescueLevel }
export interface RescueDay { date: string; items: { topicId: string; minutes: number; part: boolean }[] }
export interface RescuePlan {
  /** Every unfinished topic, in syllabus order, with what to do about it. `minutes` is the time at that level. */
  topics: PlannedTopic[]
  done: RescueTopic[]
  days: RescueDay[]
  studyDays: number
  /** The day before the exam, kept for going over things, when there are at least three days. */
  revisionDay: string | null
  budgetMin: number
  usedMin: number
  /** Marks the planned and finished topics are worth, or null when no unit marks were given. */
  marks: { covered: number; total: number } | null
}

const LEVELS: RescueLevel[] = ['skip', 'skim', 'standard', 'deep']
const TIME = [0, 0.6, 1, 1.6]
const WORTH = [0, 0.6, 0.85, 1]
const PRIORITY = [0.7, 1, 1.3]
const WEAK = 1.25

const dayNo = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / 86400000)

export function rescuePlan({ topics, unitMarks, today, examDate, minutesPerDay }: RescueInput): RescuePlan {
  const diff = dayNo(examDate) - dayNo(today)
  const available = diff < 0 ? 0 : Math.max(diff, 1)
  const revisionDay = available >= 3 ? addDays(today, available - 1) : null
  const studyDays = revisionDay ? available - 1 : available
  const budgetMin = studyDays * Math.max(0, Math.round(minutesPerDay))

  const perUnit = new Map<string, number>()
  for (const t of topics) perUnit.set(t.unitId, (perUnit.get(t.unitId) ?? 0) + 1)
  const given = [...perUnit.keys()].map((u) => unitMarks[u]).filter((m) => m !== undefined && m > 0)
  const average = given.length ? given.reduce((a, b) => a + b, 0) / given.length : 0
  const unitWorth = (u: string) => unitMarks[u] ?? (given.length ? average : perUnit.get(u)!)
  const worth = (t: RescueTopic) => (unitWorth(t.unitId) / perUnit.get(t.unitId)!) * (PRIORITY[t.priority] ?? 1) * (t.weak ? WEAK : 1)

  const open = topics.filter((t) => !t.done)
  const at = (t: RescueTopic, level: number) => Math.round(Math.max(1, t.minutes) * TIME[level])
  const steps = open
    .flatMap((t, order) => [1, 2, 3].map((to) => {
      const cost = at(t, to) - at(t, to - 1)
      return { t, order, to, cost, density: (worth(t) * (WORTH[to] - WORTH[to - 1])) / Math.max(1, cost) }
    }))
    .filter((s) => s.density > 0)
    // on a tie, reaching another topic beats going deeper into one
    .sort((a, b) => (Math.abs(a.density - b.density) > 1e-9 ? b.density - a.density : a.to - b.to || a.order - b.order))

  const level = new Map<string, number>()
  let usedMin = 0
  for (const s of steps) {
    if ((level.get(s.t.id) ?? 0) !== s.to - 1 || usedMin + s.cost > budgetMin) continue
    level.set(s.t.id, s.to)
    usedMin += s.cost
  }
  const planned: PlannedTopic[] = open.map((t) => ({ ...t, minutes: at(t, level.get(t.id) ?? 0), level: LEVELS[level.get(t.id) ?? 0] }))

  // the days: the unit worth most per minute first, topics inside a unit in syllabus order
  const chosen = planned.filter((t) => t.level !== 'skip')
  const unitRank = new Map<string, number>()
  for (const u of perUnit.keys()) {
    const list = chosen.filter((t) => t.unitId === u)
    unitRank.set(u, list.reduce((n, t) => n + worth(t), 0) / Math.max(1, list.reduce((n, t) => n + t.minutes, 0)))
  }
  const queue = [...chosen].sort((a, b) => unitRank.get(b.unitId)! - unitRank.get(a.unitId)!)
  const days: RescueDay[] = Array.from({ length: studyDays }, (_, i) => ({ date: addDays(today, i), items: [] }))
  let d = 0
  let room = minutesPerDay
  for (const t of queue) {
    let left = t.minutes
    while (left > 0 && d < days.length) {
      const take = Math.min(left, room)
      days[d].items.push({ topicId: t.id, minutes: take, part: take < t.minutes })
      left -= take
      room -= take
      if (room <= 0) { d++; room = minutesPerDay }
    }
  }

  let marks: RescuePlan['marks'] = null
  if (given.length) {
    let total = 0
    let covered = 0
    for (const [u, n] of perUnit) {
      const reached = topics.filter((t) => t.unitId === u && (t.done || (level.get(t.id) ?? 0) > 0)).length
      total += unitWorth(u)
      covered += (unitWorth(u) * reached) / n
    }
    marks = { covered: Math.round(covered), total: Math.round(total) }
  }

  return { topics: planned, done: topics.filter((t) => t.done), days, studyDays, revisionDay, budgetMin, usedMin, marks }
}
