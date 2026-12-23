/** The browser title of each address, so open tabs and history entries can be told apart. */

export interface PageNames {
  subject: (id: string) => string | undefined
  topic: (id: string) => string | undefined
}

const SIMPLE: Record<string, string> = {
  '': 'Dashboard', dashboard: 'Dashboard', welcome: 'Welcome', 'course-planner': 'Course Planner', subjects: 'Subjects', topics: 'All topics',
  classroom: 'Course Classroom', resources: 'Course Classroom', bookmarks: 'Course Classroom', questions: 'Question Bank', practice: 'Practice',
  mock: 'Mock test', rescue: 'Exam rescue plan', planner: 'Study Planner', analytics: 'Progress', settings: 'Settings', search: 'Search', group: 'Study group',
}

function decode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}

function name(path: string, names: PageNames): string {
  const [first = '', second, third] = path.split('/').filter(Boolean)
  if (first === 'planner') return SIMPLE.planner
  if (second === undefined) return SIMPLE[first] ?? 'Page not found'
  const id = decode(second)
  if (first === 'subjects') {
    const s = names.subject(id) ?? 'Subject'
    return third === 'import' ? `Import syllabus, ${s}` : s
  }
  if (first === 'topics') {
    const t = names.topic(id) ?? 'Topic'
    return third === 'edit' ? `Edit ${t}` : t
  }
  if (first === 'questions') return 'Question'
  return 'Page not found'
}

export function pageTitle(path: string, names: PageNames): string {
  return `${name(path, names)} · CourseFlow`
}
