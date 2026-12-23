/**
 * Domain model. Each group of data lives in its own slice and storage key, so any of them can sync to a
 * backend table on its own. Three layers are kept apart:
 *  A. academic workload: subjects, syllabus (units, topics, subtopics), topic details and estimates, resources;
 *  B. generated schedules: study plans, their versions and their scheduled tasks;
 *  C. actual performance: completion records, study sessions, weekly reviews.
 * Changing a deadline (B) never changes the workload (A); completing a task (C) never deletes a resource (A).
 */

export type ID = string
export type SubjectId = string

export interface SubjectDef {
  id: SubjectId
  name: string
  short: string
  /** Colour slot 0-7 in the checked categorical palette (--subj-N in index.css). */
  slot: number
  order: number
  createdAt: string
  builtin?: boolean
}

/** A subject as shown: its definition plus the CSS colour of its slot. */
export interface SubjectView extends SubjectDef {
  color: string
}

/* ------------------------------------------------------------------ syllabus */

export type Origin = 'syllabus' | 'manual'

/** Where an item came from: the exact text it was taken from, in which document. */
export interface SourceRef {
  docId?: string
  text: string
}

export interface Subtopic {
  id: ID
  title: string
  origin: Origin
  source?: SourceRef
  flags?: string[]
}

export interface Topic {
  id: ID
  /** Number as printed in the syllabus, e.g. "2.4". */
  number?: string
  title: string
  /** Heading the syllabus prints over this topic, e.g. "Process management". */
  group?: string
  subtopics: Subtopic[]
  origin: Origin
  source?: SourceRef
  flags?: string[]
}

export interface Unit {
  id: ID
  /** Label as printed, e.g. "Unit 1" or "Unit III". */
  label: string
  title: string
  hours?: string
  topics: Topic[]
  origin: Origin
  source?: SourceRef
  flags?: string[]
}

export type SyllabusSourceKind = 'received' | 'paste' | 'file' | 'json' | 'manual'

export interface SyllabusSourceInfo {
  kind: SyllabusSourceKind
  label: string
  docId?: string
  fileName?: string
  importedAt: string
  /** The full text the syllabus was extracted from, kept for traceability. */
  rawText?: string
}

export interface Syllabus {
  subjectId: SubjectId
  units: Unit[]
  source?: SyllabusSourceInfo
  meta?: { code?: string; note?: string }
  updatedAt: string
  editedAfterImport?: boolean
}

/** A syllabus as extracted but not yet imported (shown for review first). */
export interface SyllabusDraft {
  units: Unit[]
  /** Lines of the source that were not turned into units or topics. */
  skipped: { text: string; reason: string }[]
  notes: string[]
}

/** A syllabus document the owner has already supplied, ready to review and import. */
export interface ReceivedSyllabus {
  id: string
  subjectId: SubjectId
  label: string
  receivedOn: string
  format: 'pdf' | 'image' | 'text'
  fileName?: string
  meta?: { code?: string }
  /** The course-content text, word for word. */
  rawText: string
  /** How the text was turned into units, topics and subtopics. */
  method: string
  units: Unit[]
  readings: string[]
}

/* ------------------------------------------------- topic details and estimates */

export type Priority = 'low' | 'normal' | 'high'
export type Difficulty = 'easy' | 'moderate' | 'difficult'

/** One value of an estimate. The first entry is the original, the last is the one in use. */
export interface EstimateEntry {
  min: number
  at: string
  why: string
}

export interface TopicMeta {
  description?: string
  /** Reading estimate history (minutes). */
  estimates: EstimateEntry[]
  priority?: Priority
  difficulty?: Difficulty
  /** Topics to study before this one. */
  dependsOn?: ID[]
  /** A calibration suggestion you dismissed, and how many timed sessions it was based on. */
  calibrationDismissed?: { at: string; samples: number }
}

/* ------------------------------------------------------------ learning content */

export interface Definition { id: ID; term: string; definition: string }
export interface Equation { id: ID; latex: string; caption?: string }
export interface Diagram { id: ID; caption: string; src?: string; url?: string }
export interface Example { id: ID; title?: string; body: string }
export interface SolvedProblem { id: ID; problem: string; solution: string }

export interface TopicContent {
  topicId: ID
  objectives: string[]
  notes: string
  definitions: Definition[]
  equations: Equation[]
  diagrams: Diagram[]
  examples: Example[]
  solved: SolvedProblem[]
  related: ID[]
  updatedAt: string
}

/* ---------------------------------------------------------------- questions */

/** 'book': a question printed in one of your books, added as a reference (book, number, page) without its text. */
export type QuestionType = 'mcq' | 'numerical' | 'conceptual' | 'short' | 'long' | 'programming' | 'book'

export interface Question {
  id: ID
  subjectId: SubjectId
  unitId?: ID
  topicId?: ID
  type: QuestionType
  /** Not set when nobody has rated it (for example a question added from a book). */
  difficulty?: Difficulty
  marks?: number
  statement: string
  options?: string[]
  correctOption?: number
  /** Correct answer: the number for numerical questions, the model answer otherwise. */
  answer?: string
  tolerancePct?: number
  answerUnit?: string
  solution?: string
  source?: string
  previousYear?: { year?: string; exam?: string }
  createdAt: string
  updatedAt: string
}

export type AttemptResult = 'correct' | 'incorrect'

export interface Attempt {
  id: ID
  questionId: ID
  at: string
  response: string
  result: AttemptResult
  /** 'mark' and 'unmark' are a tick box being ticked or cleared, not answers: a question is done while its latest entry is not 'unmark'. */
  mode: 'bank' | 'practice' | 'mark' | 'unmark'
}

/* ---------------------------------------------------------------- resources */

/** Every resource is added by hand. Playlist videos live inside their playlist. */
export type ResourceType = 'video' | 'playlist' | 'book' | 'reading' | 'pdf' | 'questions' | 'revision' | 'custom'

export type ItemStatus = 'not-started' | 'in-progress' | 'completed'

export interface PlaylistVideo {
  id: ID
  title: string
  /** Length in seconds (0 when not entered yet). */
  sec: number
  done: boolean
  doneAt?: string
  url?: string
  /** Syllabus topics this video covers (the first decides where it is planned), or a unit when it covers no single topic. */
  topicIds?: ID[]
  unitId?: ID
  /** Planner courses only (never saved with your own playlists): */
  paid?: boolean
  section?: string
  approx?: boolean
  list?: string
  index?: number
  /** YouTube is known not to play it here (courseplanner/videoIds.json). */
  blocked?: 'embed' | 'gone' | 'region'
}

export interface Resource {
  /** Worked out when listed, never saved: the planned course that has the same lectures, and the speed a course is planned at. */
  sameAs?: ID
  speed?: number
  id: ID
  title: string
  type: ResourceType
  subjectId: SubjectId
  unitId?: ID
  topicId?: ID
  url?: string
  /** Name of a file kept on the owner's device. */
  fileRef?: string
  /** Estimated study time (minutes). Playlists add up their videos instead. */
  durationMin?: number
  /** Earlier values of durationMin (calibration keeps the original). */
  durationHistory?: EstimateEntry[]
  priority?: Priority
  notes?: string
  status: ItemStatus
  completedAt?: string
  chapter?: string
  pages?: number
  questions?: number
  videos?: PlaylistVideo[]
  createdAt: string
  updatedAt: string
}

/* ------------------------------------------------------------- notes, etc. */

export interface PersonalNote { text: string; updatedAt: string }

export type TopicStatus = ItemStatus

export interface TopicProgress {
  status: TopicStatus
  completedAt?: string
  revision?: boolean
  revisions?: string[]
  lastOpened?: string
}

export type BookmarkKind = 'topic' | 'question' | 'resource'
export interface Bookmark { kind: BookmarkKind; id: ID; at: string }

/* ------------------------------------------------------------------ workload */

/** Workload categories. Total workload = reading + lectures + practice + revision + custom. */
export type ActivityKind = 'reading' | 'lecture' | 'practice' | 'revision' | 'custom'

/** Workload completed outside a plan's own task records, per workload item key (minutes of its estimate). */
export interface ItemProgress {
  doneMin: number
  updatedAt: string
}

/** Planning pace per activity kind, approved from calibration. The estimates themselves are never rewritten. */
export interface KindCalibration {
  factor: number
  history: { factor: number; at: string; samples: number }[]
  /** A suggestion you dismissed, and how many timed sessions it was based on. */
  dismissed?: { at: string; samples: number }
}

/* -------------------------------------------------------------- study plans */

export type PlanStatus = 'draft' | 'active' | 'paused' | 'completed' | 'archived'

export interface Availability {
  /** Study minutes available on each weekday, Sunday first. 0 is a weekly rest day. */
  weekdayMin: number[]
  /** Hard ceiling for any one day. */
  maxDailyMin?: number
  /** Longest single study session; longer work is split. */
  sessionMin: number
  /** Study days kept free at the end of the plan, for slippage. */
  bufferDays: number
  /** Preferred study times, free text, e.g. "6-8 am, 9-11 pm". */
  slots?: string
  /** Different availability on particular dates (minutes). */
  dateMin?: Record<string, number>
}

export interface SchedulePrefs {
  alternateSubjects: boolean
  respectDependencies: boolean
  priorityFirst: boolean
  difficultyOrder: 'none' | 'hard-first' | 'easy-first'
  /** Relative share of study time per subject (default 1 each). */
  subjectWeights?: Record<SubjectId, number>
  revision: { enabled: boolean; intervals: number[]; sharePct: number }
}

export interface PlanScope {
  /** Whole subjects ('all') or chosen topics. */
  subjects: Record<SubjectId, 'all' | ID[]>
  kinds: ActivityKind[]
  /** Workload item keys left out by hand. */
  exclude?: string[]
  /**
   * Questions from your books to schedule, per book ("<subject>-<book key>", e.g. os-S): the sections mapped to the
   * syllabus, or the whole book. Each book section's questions are one piece of work, in the book's reading order.
   */
  books?: Record<string, 'syllabus' | 'all'>
}

export type ResumeMode = 'shift' | 'keep' | 'from-date' | 'duration'

export interface Pause {
  id: ID
  /** First paused day. */
  start: string
  /** Last paused day; open when paused until resumed by hand. */
  end?: string
  reason?: string
  /** First day back. */
  resumedOn?: string
  resume?: ResumeMode
}

export type BreakMode = 'extend' | 'buffer' | 'compensate'

export interface PlanBreak {
  id: ID
  start: string
  end: string
  label?: string
  mode: BreakMode
  createdAt: string
  /** Calendar days the deadline was moved out by (mode "extend"), so removing the break can move it back. */
  addedDays?: number
}

export type VersionReason = 'created' | 'restart' | 'continue' | 'resume' | 'replan'

export interface PlanVersion {
  id: ID
  n: number
  createdAt: string
  reason: VersionReason
  start: string
  end: string
  /** Workload already completed when this version began (continue keeps it, restart does not), per item key. */
  baseline: Record<string, number>
  /** The same, in each item's own estimate minutes (before the planning pace). */
  baselineBase?: Record<string, number>
  /** The schedule as first generated: minutes per date, kept for comparison. */
  plannedByDate: Record<string, number>
  totalMin: number
  note?: string
}

export interface StudyPlan {
  id: ID
  name: string
  status: PlanStatus
  createdAt: string
  updatedAt: string
  scope: PlanScope
  durationDays: number
  originalStart: string
  originalEnd: string
  /** First day any of the plan's work was done. */
  actualStart?: string
  currentStart: string
  currentEnd: string
  availability: Availability
  prefs: SchedulePrefs
  pauses: Pause[]
  breaks: PlanBreak[]
  versions: PlanVersion[]
  versionId: ID
  completedAt?: string
  /** Status before archiving, to restore it. */
  archivedFrom?: PlanStatus
}

export type TaskStatus = 'pending' | 'partial' | 'done' | 'skipped'

export interface TaskMove {
  from: string
  to: string
  at: string
  why?: string
}

export interface PlanTask {
  id: ID
  /** Absent for tasks outside any plan. */
  planId?: ID
  versionId?: ID
  /** The workload item this session works on (topic:<id>, res:<id>, vid:<res>:<video>, rev:<topic or res>:<n>, bq:<subject>-<book>:<section> for a book section's questions). */
  itemKey?: string
  title: string
  /** Resource, lecture or video title. */
  detail?: string
  subjectId?: SubjectId
  topicId?: ID
  resourceId?: ID
  kind: ActivityKind
  date: string
  /** Date first scheduled in this version. */
  originalDate: string
  moves?: TaskMove[]
  /** Estimated workload of this session (minutes). */
  estimateMin: number
  /** Estimated workload completed (minutes), separate from actual time spent. */
  doneMin: number
  status: TaskStatus
  completedAt?: string
  part?: [number, number]
  /**
   * Planned minutes per minute of the item's own estimate: the approved pace for its kind when it was planned.
   * Completed work counts towards the item after dividing by this, so a slower pace never inflates progress.
   */
  scale?: number
  /** Moved or edited by hand: re-planning keeps it where it is. */
  pinned?: boolean
  manual?: boolean
  /** Ticked off because its topic, lecture, resource or questions were completed elsewhere in the app; reopens if they are unticked. */
  doneElsewhere?: boolean
  partial?: { percent?: number; videos?: number; pages?: number; questions?: number }
  notes?: string
  createdAt: string
}

/* ------------------------------------------------------- actual performance */

export interface StudySession {
  id: ID
  planId?: ID
  taskId?: ID
  subjectId?: SubjectId
  topicId?: ID
  label?: string
  /** Local date the time counts for. */
  date: string
  start?: string
  end?: string
  /** Actual minutes studied. */
  minutes: number
  source: 'timer' | 'manual'
  note?: string
  createdAt: string
}

export interface ActiveTimer {
  /** Becomes the session id when finished, so a session can never be recorded twice. */
  id: ID
  planId?: ID
  taskId?: ID
  subjectId?: SubjectId
  topicId?: ID
  label: string
  startedAt: string
  /** When the current running stretch began (ms); null while paused. */
  runningSince: number | null
  /** Milliseconds counted before the current stretch. */
  accumulatedMs: number
}

export type SuggestionKind = 'move-incomplete' | 'add-time' | 'topic-estimate' | 'kind-pace' | 'lighten-day'

export interface ReviewSuggestion {
  id: ID
  kind: SuggestionKind
  text: string
  data: Record<string, unknown>
  status: 'open' | 'applied' | 'dismissed'
}

export interface WeekStats {
  plannedMin: number
  doneMin: number
  actualMin: number
  plannedTasks: number
  doneTasks: number
  incompleteTasks: number
  /** Planned for this week and moved to a later day; moved here from an earlier week; done this week but planned later. */
  movedOutTasks?: number
  movedInTasks?: number
  aheadMin?: number
  bySubject: Record<SubjectId, { plannedMin: number; doneMin: number; actualMin: number }>
  byDay: Record<string, { plannedMin: number; doneMin: number; actualMin: number; capacityMin: number }>
}

export interface WeeklyReview {
  id: ID
  planId: ID
  weekStart: string
  weekEnd: string
  createdAt: string
  stats: WeekStats
  findings: string[]
  suggestions: ReviewSuggestion[]
}

/** How missed work was handled: the days it was missed on, how much, and what was done about it. */
export interface MissedDayRecord {
  id: ID
  planId: ID
  dates: string[]
  tasks: number
  minutes: number
  resolution: 'next-day' | 'spread-week' | 'custom-date' | 'recalculate' | 'keep-deadline' | 'weekly-review'
  at: string
}

/* -------------------------------------------------------------------- misc */

export type ActivityType =
  | 'topic-opened'
  | 'topic-completed'
  | 'topic-revised'
  | 'question-attempted'
  | 'task-completed'
  | 'note-saved'
  | 'content-saved'
  | 'syllabus-imported'
  | 'session-recorded'

export interface ActivityEvent {
  at: string
  type: ActivityType
  subjectId?: SubjectId
  ref?: ID
  ok?: boolean
}

/* ---------------------------------------------------------------- classroom */

/** A note pinned to a moment of a lecture. */
export interface LectureNote { id: ID; sec: number; text: string; createdAt: string }
/** A bookmarked moment of a lecture. */
export interface LectureBookmark { id: ID; sec: number; label?: string; createdAt: string }
/** A question you set yourself at a moment of a lecture, to answer from memory when you get there. */
export interface RecallCheckpoint { id: ID; sec: number; prompt: string; answer?: string; lastResult?: 'recalled' | 'missed'; lastAt?: string; createdAt: string }
/** Your place in one lecture (a video of a playlist), with its notes, bookmarks and checkpoints. Keyed `resourceId:videoId`. */
export interface LectureState {
  resourceId: ID
  videoId: ID
  /** Where you left off (seconds). */
  posSec: number
  notes: LectureNote[]
  bookmarks: LectureBookmark[]
  checkpoints: RecallCheckpoint[]
  updatedAt: string
}

/** The result of one timed mock test. */
export interface MockRecord {
  id: ID
  subjectId: SubjectId
  at: string
  minutes: number
  tookSec: number
  total: number
  correct: number
  /** Unit id -> [correct, asked]. */
  units: Record<ID, [number, number]>
}

export type AssessmentKind = 'assignment' | 'quiz' | 'midsem' | 'endsem' | 'lab' | 'other'
export interface Assessment {
  id: ID
  subjectId: SubjectId
  kind: AssessmentKind
  title: string
  /** Due date or test day, "YYYY-MM-DD". */
  date: string
  marks?: number
  outOf?: number
  done?: boolean
}

export interface Preferences {
  fontSize: 'sm' | 'md' | 'lg' | 'xl'
  lineHeight: 'compact' | 'normal' | 'relaxed'
  readingFont: 'sans' | 'serif'
  readingWidth: 'narrow' | 'normal' | 'wide'
  /** One-time additions already made for this account (kept with it, so what you delete later stays deleted). */
  added?: string[]
  /** Exam rescue plan inputs, per subject: the date, hours a day and each unit's marks. */
  examPlans?: Record<SubjectId, { date: string; hours: number; marks: Record<ID, number> }>
  /** A daily study reminder at a local time (HH:MM). */
  reminder?: { on: boolean; time: string }
  /** Marks, tests and assignments, per subject. Here so they sync without a database change. */
  assessments?: Record<ID, Assessment>
  /** Finished mock tests, newest 50. Kept here so they sync without a database change. */
  mocks?: Record<ID, MockRecord>
  /** Minutes one question from a book counts for when planning (default 10). */
  bookQuestionMin?: number
  /** How the Dashboard greets you (optional). */
  displayName?: string
  /** "Not now" on the card that offers to bring missing content back. */
  restoreHidden?: boolean
  /** When a backup was last downloaded (ISO). */
  lastBackupAt?: string
  /** Playing speed chosen in the Classroom, per course or playlist. */
  classroomSpeed?: Record<ID, number>
  /** Lectures opened on YouTube are watched with YouTube Premium, so the lecture clock may run above 2x. */
  youtubePremium?: boolean
  /** How much moves on the site; without a choice the device decides (src/lib/motion.ts). */
  motion?: 'full' | 'calm' | 'off'
  /** The length, break and subject last chosen for the study timer. 0 minutes is no limit. */
  timerChoice?: TimerChoice
  /** The length of the timer that is running. Kept here, not on the timer, so no database change is needed. */
  timerRound?: TimerRound
  /** The hour the study day ends (0 to 6). 4 when not set. */
  dayEnd?: number
  /** From this day a tick adds only the time not already recorded for its subject that day. */
/** Playlists whose notes were copied to the planned course with the same lectures. */
  mergedLists?: ID[]
  recordFrom?: string
}

export interface TimerChoice {
  minutes: number
  breakMin: number
  subjectId?: SubjectId
  label?: string
}

export interface TimerRound {
  timerId: ID
  /** Where the timer stops counting. Extra minutes move it. */
  limitMs: number
  /** The length of a round, without the extra minutes, for the next one. */
  roundMin: number
  breakMin: number
  phase?: 'break'
}

export interface AppData {
  subjects: SubjectDef[]
  syllabi: Record<SubjectId, Syllabus>
  topicMeta: Record<ID, TopicMeta>
  content: Record<ID, TopicContent>
  questions: Question[]
  attempts: Attempt[]
  resources: Resource[]
  notes: Record<ID, PersonalNote>
  /** Course Classroom: your place, notes, bookmarks and recall checkpoints per lecture. */
  classroom: Record<string, LectureState>
  progress: Record<ID, TopicProgress>
  itemProgress: Record<string, ItemProgress>
  bookmarks: Bookmark[]
  calibration: Partial<Record<ActivityKind, KindCalibration>>
  plans: StudyPlan[]
  planTasks: PlanTask[]
  sessions: StudySession[]
  timer: ActiveTimer | null
  reviews: WeeklyReview[]
  missed: MissedDayRecord[]
  activity: ActivityEvent[]
  prefs: Preferences
  /** Course Planner: the whole saved plan (courses, ticks, dates, settings), or null until it is first opened. */
  coursePlan: Record<string, unknown> | null
}

export type SliceKey = keyof AppData
