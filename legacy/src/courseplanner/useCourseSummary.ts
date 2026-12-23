import { useEffect, useState } from 'react'
import { useSlice } from '../store/store'
import { useToday } from '../lib/useToday'

export type CfDayState = 'done' | 'partial' | 'missed' | 'planned'

/** One lecture of a planned block; done when the block's share of it has been watched. */
export interface CfLecture {
  resId: string
  videoId: string
  title: string
  sec: number
  done: boolean
  paid?: boolean
  /** Its YouTube video, where known. */
  yt?: string
}

export interface CfTodayItem {
  track: string
  title: string
  detail: string
  hrs: number
  done: boolean
  color: string
  /** Today only: the block's lectures, where its course has them. */
  lectures?: CfLecture[]
  /** Today only: what a tick marks, as hours of the course. */
  courseId?: string
  spans?: [number, number][]
}

export interface CfTrack {
  name: string
  courses: number
  hrs: number
  doneHrs: number
  finish: string
}

export interface CfExam {
  name: string
  date: string
  daysLeft: number
  color: string
}

/** A read-only digest of what the Course Planner has saved, as the dashboard and Progress page show it. */
export interface CfSummary {
  /** Which schedule today's list comes from. */
  planBy: 'lectures' | 'sections'
  today: string
  active: boolean
  totalHrs: number
  doneHrs: number
  pct: number
  tracks: CfTrack[]
  todayItems: CfTodayItem[]
  missedDays: number
  missedHrs: number
  exams: CfExam[]
  /** Courses planned to end after their exam, and whether studying the earliest exam first fixes all or some of them. */
  examRisk: { name: string; courseId: string; date: string; lateDays: number; passed: boolean }[]
  examFix: 'all' | 'some' | null
  days: Record<string, CfDayState>
  /** Monday to Sunday of this week: what is planned on each day. */
  week: Record<string, CfTodayItem[]>
}

/**
 * Reads the Course Planner's saved plan and runs its own schedule code on it. The planner is loaded on demand, so it stays out
 * of the first page load. `null` means it could not be read; `undefined` means it is still loading (or not asked for).
 */
export function useCourseSummary(on = true): CfSummary | null | undefined {
  const [summary, setSummary] = useState<CfSummary | null | undefined>(undefined)
  // the saved plan lives in the store: read again whenever it changes (a tick, a restore, a cloud pull)
  const plan = useSlice('coursePlan')
  const today = useToday()
  useEffect(() => {
    if (!on) return
    let alive = true
    const read = () => {
      import('./CourseFlow')
        .then((m) => { if (alive) setSummary(m.courseflowSummary() as CfSummary) })
        .catch(() => { if (alive) setSummary(null) })
    }
    read()
    const onVisible = () => { if (document.visibilityState === 'visible') read() }
    window.addEventListener('focus', read)
    window.addEventListener('storage', read)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.removeEventListener('focus', read)
      window.removeEventListener('storage', read)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [plan, on, today])
  return summary
}
