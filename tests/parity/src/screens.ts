/** One screen of the old app and the address it has in the new one. */
export interface Screen {
  readonly name: string;
  /** The part after `#` in the old app. */
  readonly legacy: string;
  readonly site: string;
  /** The milestone that brings it over. */
  readonly milestone: number;
  /** Set to true in the change that brings it over. From then on it must match. */
  readonly ported: boolean;
}

const later = { ported: false } as const;

export const screens: readonly Screen[] = [
  { name: 'Welcome', legacy: '/welcome', site: '/', milestone: 1, ...later },
  { name: 'Not found', legacy: '/nowhere', site: '/nowhere', milestone: 1, ...later },
  { name: 'Subjects', legacy: '/subjects', site: '/subjects', milestone: 2, ...later },
  { name: 'Subject', legacy: '/subjects/os', site: '/subjects/view?id=os', milestone: 2, ...later },
  { name: 'Syllabus import', legacy: '/subjects/daa/import', site: '/subjects/import?id=daa', milestone: 2, ...later },
  { name: 'All topics', legacy: '/topics', site: '/topics', milestone: 2, ...later },
  { name: 'Topic', legacy: '/topics/os-pdf-u3-t2', site: '/topics/view?id=os-pdf-u3-t2', milestone: 2, ...later },
  {
    name: 'Topic edit',
    legacy: '/topics/os-pdf-u3-t2/edit',
    site: '/topics/edit?id=os-pdf-u3-t2',
    milestone: 2,
    ...later,
  },
  { name: 'Course planner', legacy: '/course-planner', site: '/course-planner', milestone: 3, ...later },
  {
    name: 'Course planner, timeline',
    legacy: '/course-planner?tab=eng-timeline',
    site: '/course-planner?tab=eng-timeline',
    milestone: 3,
    ...later,
  },
  {
    name: 'Course planner, overlap',
    legacy: '/course-planner?tab=overlap',
    site: '/course-planner?tab=overlap',
    milestone: 3,
    ...later,
  },
  {
    name: 'Course planner, sections',
    legacy: '/course-planner?tab=sections',
    site: '/course-planner?tab=sections',
    milestone: 3,
    ...later,
  },
  {
    name: 'Course planner, courses',
    legacy: '/course-planner?tab=engineering',
    site: '/course-planner?tab=engineering',
    milestone: 3,
    ...later,
  },
  { name: 'Classroom', legacy: '/classroom', site: '/classroom', milestone: 4, ...later },
  {
    name: 'Lecture',
    legacy: '/classroom?r=plan%3Aos_full&v=L3',
    site: '/classroom?r=plan%3Aos_full&v=L3',
    milestone: 4,
    ...later,
  },
  { name: 'Notes', legacy: '/classroom?view=notes', site: '/classroom?view=notes', milestone: 4, ...later },
  { name: 'Library', legacy: '/classroom?view=library', site: '/classroom?view=library', milestone: 4, ...later },
  { name: 'Bookmarks', legacy: '/classroom?view=bookmarks', site: '/classroom?view=bookmarks', milestone: 4, ...later },
  { name: 'Question bank', legacy: '/questions', site: '/questions', milestone: 5, ...later },
  { name: 'Practice', legacy: '/practice', site: '/practice', milestone: 5, ...later },
  { name: 'Mock test', legacy: '/mock', site: '/mock', milestone: 5, ...later },
  { name: 'Exam rescue', legacy: '/rescue', site: '/rescue', milestone: 5, ...later },
  { name: 'Dashboard', legacy: '/', site: '/dashboard', milestone: 6, ...later },
  { name: 'Progress', legacy: '/analytics', site: '/analytics', milestone: 6, ...later },
  { name: 'Settings', legacy: '/settings', site: '/settings', milestone: 6, ...later },
  { name: 'Search', legacy: '/search', site: '/search', milestone: 6, ...later },
  { name: 'Group', legacy: '/group', site: '/group', milestone: 7, ...later },
];
