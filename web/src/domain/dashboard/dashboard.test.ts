import { describe, expect, it } from "vitest";

import {
  completionPercent,
  gardenPoints,
  type IGardenPoint,
  neededPerStudyDayMinutes,
  workloadTotals,
} from "./completion";
import { greetingFor } from "./greeting";
import type { ISubjectWorkload, IWeekDayPlan } from "./types";
import { weekTotals } from "./week";

function subject(
  id: string,
  topicCount: number,
  workloadMinutes: number,
  completedMinutes: number,
): ISubjectWorkload {
  return { id, name: id, shortName: id, color: 0, topicCount, workloadMinutes, completedMinutes };
}

describe("completionPercent", (): void => {
  it("rounds to a whole percentage", (): void => {
    expect(completionPercent(60, 240)).toBe(25);
    expect(completionPercent(1, 3)).toBe(33);
  });

  it("clamps overshoot and negative values", (): void => {
    expect(completionPercent(500, 240)).toBe(100);
    expect(completionPercent(-5, 240)).toBe(0);
  });

  it("has no answer without a workload", (): void => {
    expect(completionPercent(10, 0)).toBeNull();
  });
});

describe("gardenPoints", (): void => {
  it("marks subjects without topics or minutes as having no workload", (): void => {
    const points = gardenPoints([
      subject("a", 4, 600, 150),
      subject("b", 0, 0, 0),
      subject("c", 3, 0, 0),
      subject("d", 2, 120, 0),
    ]);
    expect(points.map((point: IGardenPoint): number | null => point.percent)).toEqual([
      25,
      null,
      null,
      0,
    ]);
  });
});

describe("workloadTotals", (): void => {
  it("adds up only subjects with a workload and caps done time per subject", (): void => {
    const totals = workloadTotals([
      subject("a", 4, 600, 900),
      subject("b", 0, 300, 100),
      subject("c", 2, 400, 100),
    ]);
    expect(totals.workloadMinutes).toBe(1000);
    expect(totals.completedMinutes).toBe(700);
    expect(totals.remainingMinutes).toBe(300);
    expect(totals.percent).toBe(70);
    expect(totals.subjectsWithWorkload).toBe(2);
  });

  it("reports no percentage when nothing has a workload", (): void => {
    expect(workloadTotals([subject("a", 0, 0, 0)]).percent).toBeNull();
  });
});

describe("neededPerStudyDayMinutes", (): void => {
  it("rounds up and needs days left", (): void => {
    expect(neededPerStudyDayMinutes(100, 3)).toBe(34);
    expect(neededPerStudyDayMinutes(100, 0)).toBeNull();
  });
});

describe("weekTotals", (): void => {
  const days: readonly IWeekDayPlan[] = [
    { date: "2026-12-14", plannedMinutes: 60, studiedMinutes: 30 },
    { date: "2026-12-15", plannedMinutes: 90, studiedMinutes: 120 },
    { date: "2026-12-16", plannedMinutes: 0, studiedMinutes: 0 },
  ];

  it("adds planned and studied time and finds the tallest bar and today", (): void => {
    expect(weekTotals(days, "2026-12-15")).toEqual({
      plannedMinutes: 150,
      studiedMinutes: 150,
      maxMinutes: 120,
      todayIndex: 1,
    });
  });

  it("returns -1 when today is outside the week", (): void => {
    expect(weekTotals(days, "2026-12-30").todayIndex).toBe(-1);
  });
});

describe("greetingFor", (): void => {
  it("follows the hour of the day", (): void => {
    expect(greetingFor(5)).toBe("morning");
    expect(greetingFor(11)).toBe("morning");
    expect(greetingFor(12)).toBe("afternoon");
    expect(greetingFor(17)).toBe("evening");
    expect(greetingFor(21)).toBe("evening");
    expect(greetingFor(22)).toBe("late");
    expect(greetingFor(2)).toBe("late");
  });
});
