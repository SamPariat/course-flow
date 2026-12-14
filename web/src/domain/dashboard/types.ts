/** A calendar date as `YYYY-MM-DD`, with no time zone. */
export type TIsoDate = string;

/** Index of a subject's colour, `--color-subj-0` to `--color-subj-7`. */
export type TSubjectColor = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** One subject with the amount of work in it and how much is done. */
export interface ISubjectWorkload {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly color: TSubjectColor;
  /** Topics in the syllabus; a subject with none has no workload to show. */
  readonly topicCount: number;
  readonly workloadMinutes: number;
  readonly completedMinutes: number;
}

/** One study session scheduled by a plan or added by hand. */
export interface IScheduledSession {
  readonly id: string;
  readonly subjectId: string;
  readonly title: string;
  /** Local start time, `YYYY-MM-DDTHH:MM`. */
  readonly startsAt: string;
  readonly minutes: number;
  readonly done: boolean;
}

/** Planned and studied time for one day of the week. */
export interface IWeekDayPlan {
  readonly date: TIsoDate;
  readonly plannedMinutes: number;
  readonly studiedMinutes: number;
}

/** What kind of upcoming event it is. */
export type TUpcomingKind = "deadline" | "break";

/** A deadline or a break coming up. */
export interface IUpcomingEvent {
  readonly id: string;
  readonly kind: TUpcomingKind;
  readonly title: string;
  readonly date: TIsoDate;
}

/** Counts shown next to the workspace links. */
export interface IWorkspaceCounts {
  readonly subjects: number;
  readonly resources: number;
  readonly lecturesWatched: number;
  readonly lecturesTotal: number;
  readonly questions: number;
}

/** The last thing the student studied, so they can continue. */
export interface IContinueItem {
  readonly id: string;
  readonly title: string;
}

/** Everything the dashboard needs from the server, before any rules are applied. */
export interface IDashboardSnapshot {
  readonly today: TIsoDate;
  readonly planRunning: boolean;
  /** Study days left in the running plan; 0 when no plan is running. */
  readonly studyDaysLeft: number;
  readonly subjects: readonly ISubjectWorkload[];
  readonly sessions: readonly IScheduledSession[];
  /** Seven days, Monday first. */
  readonly week: readonly IWeekDayPlan[];
  readonly upcoming: readonly IUpcomingEvent[];
  readonly counts: IWorkspaceCounts;
  readonly continueItem: IContinueItem | null;
}
