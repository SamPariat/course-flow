/**
 * Spreadsheet (CSV) exports: study plans, scheduled tasks, study sessions, workload by subject and topic,
 * and daily and weekly analytics. Durations are in minutes so the numbers add up in a spreadsheet.
 */
import type { AppData } from '../types/models'
import { subjectById } from '../data/subjects'
import { buildIndex } from './derive'
import { groupTotals, KIND_LABEL, KINDS, originalTopicEstimate, topicEstimate, workItems } from './workload'
import { performance, PERFORMANCE_LABEL, planTotals } from './planStats'
import { daySeries, weekSeries } from './progress'
import { addDays, dateKeyOfIso, todayKey } from './dates'

type Cell = string | number | boolean | undefined | null

/** One CSV field: quoted when needed, and never read as a formula by a spreadsheet. */
function field(v: Cell): string {
  if (v === undefined || v === null) return ''
  let s = typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '') : String(v)
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(header: string[], rows: Cell[][]): string {
  // The byte-order mark makes spreadsheet apps read the file as UTF-8.
  return '﻿' + [header, ...rows].map((r) => r.map(field).join(',')).join('\r\n') + '\r\n'
}

const subjectName = (id?: string) => (id ? subjectById(id)?.name ?? id : '')

export function plansCsv(data: AppData): string {
  return toCsv(
    ['Plan', 'Status', 'Created', 'Original start', 'Original end', 'Current start', 'Current end', 'Duration (days)', 'Workload (min)', 'Done (min)', 'Done (%)', 'Schedule performance', 'Versions', 'Pauses', 'Breaks'],
    data.plans.map((p) => {
      const t = planTotals(p, data.planTasks)
      return [p.name, p.status, dateKeyOfIso(p.createdAt), p.originalStart, p.originalEnd, p.currentStart, p.currentEnd, p.durationDays, t.totalMin, t.doneMin, t.pct,
        p.status === 'draft' ? '' : PERFORMANCE_LABEL[performance(p, data.planTasks).status], p.versions.length, p.pauses.length, p.breaks.length]
    }),
  )
}

export function tasksCsv(data: AppData): string {
  const plans = new Map(data.plans.map((p) => [p.id, p]))
  const idx = buildIndex(data.syllabi)
  return toCsv(
    ['Plan', 'Version', 'Current version', 'Date', 'Originally planned for', 'Times moved', 'Activity', 'Task', 'Detail', 'Subject', 'Topic', 'Estimate (min)', 'Done (min)', 'Status', 'Completed at', 'Added by hand', 'Notes'],
    [...data.planTasks].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((t) => {
      const p = t.planId ? plans.get(t.planId) : undefined
      return [p?.name ?? 'Outside plans', p?.versions.find((v) => v.id === t.versionId)?.n, p ? p.versionId === t.versionId : '', t.date, t.originalDate, t.moves?.length ?? 0, KIND_LABEL[t.kind], t.title, t.detail,
        subjectName(t.subjectId), t.topicId ? idx.byTopic.get(t.topicId)?.topic.title : '', t.estimateMin, Math.min(t.doneMin, t.estimateMin), t.status, t.completedAt, !!t.manual, t.notes]
    }),
  )
}

export function sessionsCsv(data: AppData): string {
  const plans = new Map(data.plans.map((p) => [p.id, p.name]))
  const tasks = new Map(data.planTasks.map((t) => [t.id, t.title]))
  const idx = buildIndex(data.syllabi)
  return toCsv(
    ['Date', 'Start', 'End', 'Minutes', 'Recorded with', 'Plan', 'Task', 'Subject', 'Topic', 'Label', 'Note'],
    [...data.sessions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((s) => [
      s.date, s.start, s.end, s.minutes, s.source === 'timer' ? 'Timer' : 'Entered by hand', s.planId ? plans.get(s.planId) ?? '' : '', s.taskId ? tasks.get(s.taskId) ?? '' : '',
      subjectName(s.subjectId), s.topicId ? idx.byTopic.get(s.topicId)?.topic.title : '', s.label, s.note,
    ]),
  )
}

export function subjectWorkloadCsv(data: AppData): string {
  const items = workItems(data)
  const by = groupTotals(items, 'subject')
  const studied = new Map<string, number>()
  for (const s of data.sessions) if (s.subjectId) studied.set(s.subjectId, (studied.get(s.subjectId) ?? 0) + s.minutes)
  return toCsv(
    ['Subject', 'Workload (min)', 'Done (min)', 'Remaining (min)', 'Done (%)', ...KINDS.map((k) => `${KIND_LABEL[k]} (min)`), 'Study time (min)'],
    [...by].map(([sid, t]) => {
      const kinds = groupTotals(t.items, 'kind')
      return [subjectName(sid), t.estimateMin, t.doneMin, t.remainingMin, t.pct, ...KINDS.map((k) => kinds.get(k)?.estimateMin ?? 0), studied.get(sid) ?? 0]
    }),
  )
}

export function topicWorkloadCsv(data: AppData): string {
  const idx = buildIndex(data.syllabi)
  const by = groupTotals(workItems(data), 'topic')
  const studied = new Map<string, number>()
  for (const s of data.sessions) if (s.topicId) studied.set(s.topicId, (studied.get(s.topicId) ?? 0) + s.minutes)
  const rows = idx.topics.map((e) => {
    const t = by.get(e.topic.id)
    const meta = data.topicMeta[e.topic.id]
    const p = data.progress[e.topic.id]
    return [subjectName(e.subjectId), e.unit.label, e.topic.title, originalTopicEstimate(meta, e.topic), topicEstimate(meta, e.topic), (t?.estimateMin ?? 0) - topicEstimate(meta, e.topic) > 0 ? (t?.estimateMin ?? 0) - topicEstimate(meta, e.topic) : 0,
      t?.estimateMin ?? 0, t?.doneMin ?? 0, t?.remainingMin ?? 0, t?.pct ?? 0, meta?.priority ?? 'normal', p?.status ?? 'not-started', p?.completedAt, studied.get(e.topic.id) ?? 0]
  })
  return toCsv(['Subject', 'Unit', 'Topic', 'Original reading estimate (min)', 'Current reading estimate (min)', 'Other work (min)', 'Workload (min)', 'Done (min)', 'Remaining (min)', 'Done (%)', 'Priority', 'Status', 'Completed at', 'Study time (min)'], rows)
}

/** Earliest day with any record, so daily and weekly exports cover the whole history (at most two years). */
function firstDay(data: AppData): string {
  const today = todayKey()
  const dates = [...data.sessions.map((s) => s.date), ...data.planTasks.map((t) => t.date), ...data.plans.map((p) => p.originalStart)].filter((d) => d <= today).sort()
  const first = dates[0] ?? today
  const min = addDays(today, -730)
  return first < min ? min : first
}

export function dailyCsv(data: AppData): string {
  const days = daySeries(data, firstDay(data), todayKey())
  return toCsv(['Date', 'Planned workload (min)', 'Workload done (min)', 'Study time (min)', 'Tasks scheduled', 'Tasks completed', 'Study day', 'Break or pause'],
    days.map((d) => [d.date, d.plannedMin, d.doneMin, d.actualMin, d.scheduled, d.completed, d.active, d.blocked]))
}

export function weeklyCsv(data: AppData): string {
  const weeks = weekSeries(daySeries(data, firstDay(data), todayKey()))
  return toCsv(['Week starting', 'Planned workload (min)', 'Workload done (min)', 'Done (%)', 'Study time (min)', 'Tasks scheduled', 'Tasks completed'],
    weeks.map((w) => [w.weekStart, w.plannedMin, w.doneMin, w.plannedMin ? Math.round((w.doneMin / w.plannedMin) * 100) : '', w.actualMin, w.scheduled, w.completed]))
}

export const CSV_EXPORTS: { id: string; label: string; hint: string; file: string; build: (d: AppData) => string }[] = [
  { id: 'plans', label: 'Study plans', hint: 'One row per plan: dates, workload, progress and status.', file: 'study-plans', build: plansCsv },
  { id: 'tasks', label: 'Scheduled tasks', hint: 'Every task of every plan version, with original and current dates.', file: 'scheduled-tasks', build: tasksCsv },
  { id: 'sessions', label: 'Study sessions', hint: 'Your actual study time, timed or entered by hand.', file: 'study-sessions', build: sessionsCsv },
  { id: 'subjects', label: 'Workload by subject', hint: 'Total, done and remaining, split by activity.', file: 'subject-workload', build: subjectWorkloadCsv },
  { id: 'topics', label: 'Workload by topic', hint: 'Original and current estimates, progress and study time per topic.', file: 'topic-workload', build: topicWorkloadCsv },
  { id: 'daily', label: 'Daily analytics', hint: 'Planned and done workload and study time for each day.', file: 'daily-analytics', build: dailyCsv },
  { id: 'weekly', label: 'Weekly analytics', hint: 'The same, by week.', file: 'weekly-analytics', build: weeklyCsv },
]
