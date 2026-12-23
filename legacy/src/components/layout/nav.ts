import {
  ChartColumn, ListVideo, FileQuestionMark, LayoutDashboard, Library, MonitorPlay, Settings, type LucideIcon,
} from 'lucide-react'
import type { SolidName } from '../ui/SolidIcons'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** The solid shape shown in the menu. */
  solid: SolidName
  end?: boolean
  /** Second key of the "g then key" shortcut. */
  key: string
  /** Other paths that belong to this section (it stays marked while you are on them). */
  also?: string[]
  desc: string
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Plan',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, solid: 'house', end: true, key: 'd', desc: "Today's lectures, progress and what is coming up" },
      { to: '/course-planner', label: 'Course Planner', icon: ListVideo, solid: 'calendar-dots', key: 'l', desc: 'Lecture-by-lecture timelines for your courses, with a day planner, exam dates and replanning' },
    ],
  },
  {
    label: 'Study',
    items: [
      { to: '/subjects', label: 'Subjects', icon: Library, solid: 'book-open', key: 's', also: ['/topics', '/rescue'], desc: 'The syllabus: subjects, units and topics' },
      { to: '/classroom', label: 'Course Classroom', icon: MonitorPlay, solid: 'monitor-play', key: 'c', also: ['/resources'], desc: 'Your lectures, playlists, books and notes in one place; watch with an outline, timestamped notes, bookmarks and recall checkpoints' },
      { to: '/questions', label: 'Question Bank', icon: FileQuestionMark, solid: 'exam', key: 'q', also: ['/practice', '/mock'], desc: 'Questions by book and section, practice and mock tests' },
    ],
  },
  {
    label: 'Track',
    items: [
      { to: '/analytics', label: 'Progress', icon: ChartColumn, solid: 'chart-bar', key: 'a', desc: 'Workload completed, time studied and schedule performance' },
      { to: '/settings', label: 'Settings', icon: Settings, solid: 'gear-six', key: ',', desc: 'Backup, export and restore, account, reading options' },
    ],
  },
]

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items)

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
export const MOD = isMac ? '⌘' : 'Ctrl'
