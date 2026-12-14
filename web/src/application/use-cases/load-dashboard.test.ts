import { describe, expect, it } from "vitest";

import type { IGardenPoint } from "../../domain/dashboard/completion";
import type { IDashboardSnapshot } from "../../domain/dashboard/types";
import type { IClock } from "../ports/i-clock";
import type { IDashboardGateway } from "../ports/i-dashboard-gateway";
import { type ISessionView, LoadDashboard } from "./load-dashboard";

class FakeGateway implements IDashboardGateway {
  public constructor(private readonly snapshot: IDashboardSnapshot) {}

  public load(): Promise<IDashboardSnapshot> {
    return Promise.resolve(this.snapshot);
  }
}

class FixedClock implements IClock {
  public constructor(private readonly hour: number) {}

  public now(): Date {
    return new Date(2026, 11, 15, this.hour, 0);
  }
}

const BASE: IDashboardSnapshot = {
  today: "2026-12-15",
  planRunning: true,
  studyDaysLeft: 10,
  subjects: [
    {
      id: "s1",
      name: "Sample Subject 1",
      shortName: "S1",
      color: 0,
      topicCount: 5,
      workloadMinutes: 600,
      completedMinutes: 150,
    },
    {
      id: "s2",
      name: "Sample Subject 2",
      shortName: "S2",
      color: 1,
      topicCount: 0,
      workloadMinutes: 0,
      completedMinutes: 0,
    },
  ],
  sessions: [
    {
      id: "b",
      subjectId: "s1",
      title: "Practice set",
      startsAt: "2026-12-15T14:00",
      minutes: 45,
      done: false,
    },
    {
      id: "a",
      subjectId: "s1",
      title: "Reading",
      startsAt: "2026-12-15T09:00",
      minutes: 60,
      done: true,
    },
    {
      id: "c",
      subjectId: "s1",
      title: "Tomorrow",
      startsAt: "2026-12-16T09:00",
      minutes: 60,
      done: false,
    },
    {
      id: "d",
      subjectId: "gone",
      title: "Orphan",
      startsAt: "2026-12-15T20:00",
      minutes: 30,
      done: false,
    },
  ],
  week: [
    { date: "2026-12-14", plannedMinutes: 60, studiedMinutes: 40 },
    { date: "2026-12-15", plannedMinutes: 105, studiedMinutes: 60 },
  ],
  upcoming: [{ id: "u1", kind: "deadline", title: "Sample deadline", date: "2026-12-20" }],
  counts: { subjects: 2, resources: 0, lecturesWatched: 0, lecturesTotal: 0, questions: 0 },
  continueItem: null,
};

describe("LoadDashboard", (): void => {
  it("applies the rules to the snapshot", async (): Promise<void> => {
    const view = await new LoadDashboard(new FakeGateway(BASE), new FixedClock(10)).execute();
    expect(view.greeting).toBe("morning");
    expect(view.garden.map((point: IGardenPoint): number | null => point.percent)).toEqual([
      25,
      null,
    ]);
    expect(view.totals.workloadMinutes).toBe(600);
    expect(view.totals.remainingMinutes).toBe(450);
    expect(view.totals.neededPerStudyDayMinutes).toBe(45);
    expect(view.totals.studiedThisWeekMinutes).toBe(100);
    expect(view.totals.plannedThisWeekMinutes).toBe(165);
    expect(view.week.todayIndex).toBe(1);
  });

  it("lists only today's sessions, in time order, with subject name and colour", async (): Promise<void> => {
    const view = await new LoadDashboard(new FakeGateway(BASE), new FixedClock(10)).execute();
    expect(view.sessions.map((session: ISessionView): string => session.id)).toEqual([
      "a",
      "b",
      "d",
    ]);
    expect(view.sessions[0]?.subjectName).toBe("Sample Subject 1");
    expect(view.sessions[2]?.subjectName).toBe("");
  });

  it("needs no per-day figure when no plan is running", async (): Promise<void> => {
    const idle: IDashboardSnapshot = {
      ...BASE,
      planRunning: false,
      studyDaysLeft: 0,
      sessions: [],
    };
    const view = await new LoadDashboard(new FakeGateway(idle), new FixedClock(23)).execute();
    expect(view.greeting).toBe("late");
    expect(view.totals.neededPerStudyDayMinutes).toBeNull();
    expect(view.sessions).toEqual([]);
  });
});
