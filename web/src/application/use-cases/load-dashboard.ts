import {
  gardenPoints,
  type IGardenPoint,
  neededPerStudyDayMinutes,
  workloadTotals,
} from "../../domain/dashboard/completion";
import { greetingFor, type TGreeting } from "../../domain/dashboard/greeting";
import type {
  IContinueItem,
  IScheduledSession,
  ISubjectWorkload,
  IUpcomingEvent,
  IWeekDayPlan,
  IWorkspaceCounts,
  TIsoDate,
  TSubjectColor,
} from "../../domain/dashboard/types";
import { weekTotals } from "../../domain/dashboard/week";
import type { IClock } from "../ports/i-clock";
import type { IDashboardGateway } from "../ports/i-dashboard-gateway";

/** A session on today's list, with its subject's name and colour. */
export interface ISessionView {
  readonly id: string;
  readonly title: string;
  readonly startsAt: string;
  readonly minutes: number;
  readonly done: boolean;
  readonly subjectName: string;
  readonly color: TSubjectColor;
}

/** The week's bars and totals. */
export interface IWeekView {
  readonly days: readonly IWeekDayPlan[];
  readonly plannedMinutes: number;
  readonly studiedMinutes: number;
  readonly maxMinutes: number;
  readonly todayIndex: number;
}

/** The numbers in the strip at the bottom of the dashboard. */
export interface ITotalsView {
  readonly workloadMinutes: number;
  readonly completedMinutes: number;
  readonly remainingMinutes: number;
  readonly percent: number | null;
  readonly subjectsWithWorkload: number;
  readonly studiedThisWeekMinutes: number;
  readonly plannedThisWeekMinutes: number;
  /** Null when no plan is running. */
  readonly neededPerStudyDayMinutes: number | null;
}

/** Everything the dashboard screen renders. */
export interface IDashboardView {
  readonly today: TIsoDate;
  readonly greeting: TGreeting;
  readonly planRunning: boolean;
  readonly sessions: readonly ISessionView[];
  readonly garden: readonly IGardenPoint[];
  readonly week: IWeekView;
  readonly upcoming: readonly IUpcomingEvent[];
  readonly counts: IWorkspaceCounts;
  readonly continueItem: IContinueItem | null;
  readonly totals: ITotalsView;
}

/**
 * Use case: load the dashboard and apply its rules (greeting, completion, week and workload
 * totals). The screen only renders the result.
 */
export class LoadDashboard {
  /**
   * Creates the use case.
   *
   * @param gateway - Where the data comes from.
   * @param clock - Tells the hour, for the greeting.
   */
  public constructor(
    private readonly gateway: IDashboardGateway,
    private readonly clock: IClock,
  ) {}

  /**
   * Loads the dashboard.
   *
   * @returns The view the screen renders.
   */
  public async execute(): Promise<IDashboardView> {
    const snapshot = await this.gateway.load();
    const totals = workloadTotals(snapshot.subjects);
    const week = weekTotals(snapshot.week, snapshot.today);
    return {
      today: snapshot.today,
      greeting: greetingFor(this.clock.now().getHours()),
      planRunning: snapshot.planRunning,
      sessions: this.sessionViews(snapshot.sessions, snapshot.subjects, snapshot.today),
      garden: gardenPoints(snapshot.subjects),
      week: { days: snapshot.week, ...week },
      upcoming: snapshot.upcoming,
      counts: snapshot.counts,
      continueItem: snapshot.continueItem,
      totals: {
        ...totals,
        studiedThisWeekMinutes: week.studiedMinutes,
        plannedThisWeekMinutes: week.plannedMinutes,
        neededPerStudyDayMinutes: snapshot.planRunning
          ? neededPerStudyDayMinutes(totals.remainingMinutes, snapshot.studyDaysLeft)
          : null,
      },
    };
  }

  private sessionViews(
    sessions: readonly IScheduledSession[],
    subjects: readonly ISubjectWorkload[],
    today: TIsoDate,
  ): readonly ISessionView[] {
    return sessions
      .filter((session: IScheduledSession): boolean => session.startsAt.startsWith(today))
      .sort((a: IScheduledSession, b: IScheduledSession): number =>
        a.startsAt.localeCompare(b.startsAt),
      )
      .map((session: IScheduledSession): ISessionView => {
        const subject = subjects.find(
          (candidate: ISubjectWorkload): boolean => candidate.id === session.subjectId,
        );
        return {
          id: session.id,
          title: session.title,
          startsAt: session.startsAt,
          minutes: session.minutes,
          done: session.done,
          subjectName: subject?.name ?? "",
          color: subject?.color ?? 0,
        };
      });
  }
}
