/**
 * The study timer. One timer at a time, stored like any other data, so a refresh (or closing the tab)
 * never loses a running session: elapsed time is worked out from timestamps, not counted in memory.
 * Finishing records exactly one session; the session takes the timer's id, so it can never be counted twice.
 */
import { useEffect, useState } from 'react'
import type { ActiveTimer, ID, StudySession, SubjectId, TimerChoice, TimerRound } from '../types/models'
import { getState, setSlice, useSlice } from './store'
import { uid } from '../lib/id'
import { dateKeyOfIso, nowIso, todayKey } from '../lib/dates'
import { logActivity } from './actions'
import { subjectById } from '../data/subjects'

export const MAX_TIMER_MIN = 720

/** A length as you type it: minutes ("90") or hours and minutes ("1:30"), from 1 minute to 12 hours. */
export function parseLength(text: string): number | undefined {
  const m = /^(?:(\d{1,2}):([0-5]?\d)|(\d{1,3}))$/.exec(text.trim())
  if (!m) return undefined
  const min = m[3] === undefined ? Number(m[1]) * 60 + Number(m[2]) : Number(m[3])
  return min >= 1 && min <= MAX_TIMER_MIN ? min : undefined
}

/** The length set for this timer, when it has one. */
export function roundOf(t: ActiveTimer): TimerRound | undefined {
  const r = getState().prefs.timerRound
  return r && r.timerId === t.id ? r : undefined
}

const counted = (t: ActiveTimer, now: number) => t.accumulatedMs + (t.runningSince ? Math.max(0, now - t.runningSince) : 0)

/** Time on the clock. A timer with a length stops counting there, however long you were away. */
export function elapsedMs(t: ActiveTimer, now = Date.now()): number {
  const limit = roundOf(t)?.limitMs
  return limit ? Math.min(counted(t, now), limit) : counted(t, now)
}

/** Time left, or nothing for a timer with no limit. */
export function remainingMs(t: ActiveTimer, now = Date.now()): number | undefined {
  const limit = roundOf(t)?.limitMs
  return limit ? Math.max(0, limit - elapsedMs(t, now)) : undefined
}

export const onBreak = (t: ActiveTimer | null | undefined): boolean => !!t && roundOf(t)?.phase === 'break'

export const hasEnded = (t: ActiveTimer, now = Date.now()): boolean => remainingMs(t, now) === 0

export interface TimerTarget {
  planId?: ID
  taskId?: ID
  subjectId?: SubjectId
  topicId?: ID
  label: string
}

/** Recorded time changed, so ticks of the same subject and day may add more or less. */
function recount(): void {
  if (getState().coursePlan) void import('../courseplanner/CourseFlow').then((m) => m.recountStudy()).catch(() => undefined)
}

const setRound = (round: TimerRound | undefined) => setSlice('prefs', (p) => ({ ...p, timerRound: round }))

function begin(target: TimerTarget, round?: Omit<TimerRound, 'timerId'>): void {
  const t: ActiveTimer = { id: uid('ses-'), ...target, startedAt: nowIso(), runningSince: Date.now(), accumulatedMs: 0 }
  if (round) setRound({ timerId: t.id, ...round })
  setSlice('timer', () => t)
}

/** Starts a timer, ending a break if one is running. Returns false when a study timer is already running. */
export function startTimer(target: TimerTarget, length?: { minutes: number; breakMin: number }): boolean {
  const current = getState().timer
  if (current && roundOf(current)?.phase !== 'break') return false
  begin(target, length?.minutes ? { limitMs: length.minutes * 60000, roundMin: length.minutes, breakMin: length.breakMin } : undefined)
  return true
}

export function rememberChoice(choice: TimerChoice): void {
  setSlice('prefs', (p) => ({ ...p, timerChoice: choice }))
}

/** Starts with what was chosen last time (no limit until something has been chosen). */
export function startFromChoice(): boolean {
  const c = getState().prefs.timerChoice
  const subject = subjectById(c?.subjectId)
  return startTimer({ label: subject ? `${subject.short} study` : 'Study session', subjectId: subject?.id }, c)
}

/** More time on the same timer, counted from now. */
export function addMinutes(minutes: number): void {
  const t = getState().timer
  const round = t && roundOf(t)
  if (!t || !round) return
  const accumulatedMs = elapsedMs(t)
  const running = !!t.runningSince || accumulatedMs >= round.limitMs
  setRound({ ...round, limitMs: round.limitMs + minutes * 60000 })
  setSlice('timer', () => ({ ...t, accumulatedMs, runningSince: running ? Date.now() : null }))
}

/** Records the round just done and starts its break. Returns the recorded session. */
export function startBreak(): StudySession | undefined {
  const t = getState().timer
  const round = t && roundOf(t)
  if (!t || !round?.breakMin || round.phase) return
  const session = finishTimer()
  begin({ label: t.label, subjectId: t.subjectId }, { limitMs: round.breakMin * 60000, roundMin: round.roundMin, breakMin: round.breakMin, phase: 'break' })
  return session
}

/** After a break: the next round, the same length, when you ask for it. */
export function nextRound(): void {
  const t = getState().timer
  const round = t && roundOf(t)
  if (!t || round?.phase !== 'break') return
  startTimer({ label: t.label, subjectId: t.subjectId }, { minutes: round.roundMin, breakMin: round.breakMin })
}

export function pauseTimer(): void {
  setSlice('timer', (t) => (t && t.runningSince ? { ...t, accumulatedMs: elapsedMs(t), runningSince: null } : t))
}

export function resumeTimer(): void {
  setSlice('timer', (t) => (t && !t.runningSince ? { ...t, runningSince: Date.now() } : t))
}

/** Drops the timer without recording it. Returns what puts it back, still running as it was. */
export function discardTimer(): () => void {
  const { timer, prefs } = getState()
  setSlice('timer', () => null)
  return () => {
    if (!timer || getState().timer) return
    if (prefs.timerRound?.timerId === timer.id) setRound(prefs.timerRound)
    setSlice('timer', () => timer)
  }
}

/** Alt+T: start with the last choice, or pause / resume the running one. */
export function toggleTimerFromKeyboard(): void {
  const t = getState().timer
  if (!t) startFromChoice()
  else if (t.runningSince) pauseTimer()
  else resumeTimer()
}

/** Stops the timer and records its session (actual minutes may be corrected by hand). Returns the session. */
export function finishTimer(opts: { minutes?: number; note?: string } = {}): StudySession | undefined {
  const t = getState().timer
  if (!t) return undefined
  // A break is not study time.
  if (roundOf(t)?.phase === 'break') {
    discardTimer()
    return undefined
  }
  const minutes = Math.max(0, Math.round(opts.minutes ?? Math.round(elapsedMs(t) / 60000)))
  const end = nowIso()
  const session: StudySession = {
    id: t.id, planId: t.planId, taskId: t.taskId, subjectId: t.subjectId, topicId: t.topicId, label: t.label,
    date: dateKeyOfIso(t.startedAt), start: t.startedAt, end, minutes, source: 'timer', note: opts.note?.trim() || undefined, createdAt: end,
  }
  setSlice('timer', () => null)
  if (minutes > 0) {
    setSlice('sessions', (l) => (l.some((s) => s.id === session.id) ? l : [...l, session]))
    logActivity('session-recorded', { subjectId: t.subjectId, ref: t.taskId })
    recount()
  }
  return session
}

/**
 * Minutes a lecture has played, added to that lecture's entry for the day. A timer for the same subject (or for no subject)
 * already counts them. Ticking the lecture later adds only what was not played.
 */
export function logWatching(at: { resId: ID; videoId: ID; subjectId?: ID; label: string }, minutes: number): void {
  const t = getState().timer
  if (minutes <= 0 || (t?.runningSince && !onBreak(t) && (!t.subjectId || t.subjectId === at.subjectId))) return
  const date = todayKey()
  const id = `pl:${date}:${at.resId}:${at.videoId}`
  const now = nowIso()
  setSlice('sessions', (l) => {
    const was = l.find((s) => s.id === id)
    if (was) return l.map((s) => (s === was ? { ...s, minutes: s.minutes + minutes, end: now } : s))
    return [...l, { id, subjectId: at.subjectId, label: at.label, date, start: new Date(Date.now() - minutes * 60_000).toISOString(), end: now, minutes, source: 'timer', note: 'Lecture played', createdAt: now }]
  })
  recount()
}

/** Study time entered by hand. */
export function logSession(input: Omit<StudySession, 'id' | 'createdAt' | 'source'> & { source?: StudySession['source'] }): StudySession {
  const s: StudySession = { ...input, id: uid('ses-'), date: input.date || todayKey(), minutes: Math.max(0, Math.round(input.minutes)), source: input.source ?? 'manual', createdAt: nowIso() }
  setSlice('sessions', (l) => [...l, s])
  logActivity('session-recorded', { subjectId: s.subjectId, ref: s.taskId })
  recount()
  return s
}

export function updateSession(id: ID, patch: Partial<Pick<StudySession, 'minutes' | 'date' | 'note'>>): void {
  setSlice('sessions', (l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  recount()
}

export function deleteSession(id: ID): void {
  setSlice('sessions', (l) => l.filter((s) => s.id !== id))
  recount()
}

/** The running timer, re-rendering every second while it runs. */
export function useTimer(): { timer: ActiveTimer | null; ms: number; running: boolean } {
  const timer = useSlice('timer')
  useSlice('prefs') // the timer's length lives there
  const [now, setNow] = useState(() => Date.now())
  const running = !!timer?.runningSince
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])
  return { timer, ms: timer ? elapsedMs(timer, running ? Math.max(now, Date.now()) : now) : 0, running }
}
