import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { IDashboardGateway } from "../../../../../application/ports/i-dashboard-gateway";
import type { IDashboardSnapshot } from "../../../../../domain/dashboard/types";
import { FakeClock, renderApp } from "../../../../../test/render-app";

class FakeGateway implements IDashboardGateway {
  public constructor(private readonly snapshot: IDashboardSnapshot) {}

  public load(): Promise<IDashboardSnapshot> {
    return Promise.resolve(this.snapshot);
  }
}

class FailingGateway implements IDashboardGateway {
  public load(): Promise<IDashboardSnapshot> {
    return Promise.reject(new Error("offline"));
  }
}

const BUSY: IDashboardSnapshot = {
  today: "2026-12-15",
  planRunning: true,
  studyDaysLeft: 5,
  subjects: [
    {
      id: "a",
      name: "Sample subject A",
      shortName: "SA",
      color: 0,
      topicCount: 4,
      workloadMinutes: 600,
      completedMinutes: 300,
    },
    {
      id: "b",
      name: "Sample subject B",
      shortName: "SB",
      color: 1,
      topicCount: 0,
      workloadMinutes: 0,
      completedMinutes: 0,
    },
  ],
  sessions: [
    {
      id: "s1",
      subjectId: "a",
      title: "Sample reading",
      startsAt: "2026-12-15T09:00",
      minutes: 90,
      done: true,
    },
    {
      id: "s2",
      subjectId: "a",
      title: "Sample practice",
      startsAt: "2026-12-15T15:30",
      minutes: 45,
      done: false,
    },
  ],
  week: [
    { date: "2026-12-14", plannedMinutes: 120, studiedMinutes: 60 },
    { date: "2026-12-15", plannedMinutes: 135, studiedMinutes: 90 },
    { date: "2026-12-16", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-17", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-18", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-19", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-20", plannedMinutes: 0, studiedMinutes: 0 },
  ],
  upcoming: [
    { id: "u1", kind: "deadline", title: "Sample deadline", date: "2026-12-20" },
    { id: "u2", kind: "break", title: "Sample break", date: "2026-12-22" },
  ],
  counts: { subjects: 2, resources: 1, lecturesWatched: 3, lecturesTotal: 10, questions: 1200 },
  continueItem: { id: "c1", title: "Sample lecture" },
};

describe("dashboard (sample data, no plan)", (): void => {
  it("greets by the hour and shows the empty state and the garden in English", async (): Promise<void> => {
    await renderApp("/");
    expect(await screen.findByRole("heading", { level: 1, name: "Up late." })).not.toBeNull();
    expect(screen.getByText(/No study plan is running/u)).not.toBeNull();
    expect(screen.getByRole("heading", { name: "No active study plan" })).not.toBeNull();
    expect(screen.getByRole("link", { name: "Create your first study plan" })).not.toBeNull();
    expect(screen.getByText("5 subjects")).not.toBeNull();
    expect(screen.getByText("0 of 20 lectures watched")).not.toBeNull();

    const garden = screen.getByRole("img", { name: /Your garden/u });
    expect(garden).not.toBeNull();
    const table = screen.getByRole("table", { name: /Share of each subject/u });
    expect(
      within(table).getByRole("row", { name: /Sample subject 4 no workload/u }),
    ).not.toBeNull();
    expect(within(table).getByRole("row", { name: /Sample subject 1 0% done/u })).not.toBeNull();

    const totals = screen.getByLabelText("Totals");
    expect(within(totals).getByText("Workload remaining")).not.toBeNull();
    expect(within(totals).getByText("Across 4 subjects")).not.toBeNull();
    expect(within(totals).getByText("No plan running")).not.toBeNull();
  });

  it("renders the same screen in Hindi", async (): Promise<void> => {
    await renderApp("/", { language: "hi" });
    expect(
      await screen.findByRole("heading", { level: 1, name: "देर रात तक जाग रहे हैं।" }),
    ).not.toBeNull();
    expect(screen.getByRole("heading", { name: "आपका बगीचा" })).not.toBeNull();
    expect(screen.getByRole("heading", { name: "कोई चालू योजना नहीं" })).not.toBeNull();
    expect(screen.getByText("5 विषय")).not.toBeNull();
    expect(screen.getByRole("table", { name: /हर विषय का कितना काम पूरा हुआ/u })).not.toBeNull();
    expect(document.documentElement.lang).toBe("hi");
  });
});

describe("dashboard (running plan)", (): void => {
  it("lists today's sessions, the week, what is coming up and the totals", async (): Promise<void> => {
    await renderApp("/", {
      clock: new FakeClock(new Date(2026, 11, 15, 8, 0)),
      dashboardGateway: new FakeGateway(BUSY),
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Good morning." })).not.toBeNull();
    const sessions = screen.getByRole("list", { name: "Today's sessions" });
    expect(within(sessions).getAllByRole("listitem")).toHaveLength(2);
    expect(within(sessions).getByText("Done")).not.toBeNull();
    expect(within(sessions).getByText("To do")).not.toBeNull();

    expect(screen.getByText("Sample deadline")).not.toBeNull();
    expect(screen.getByText("2.5 h of 4.3 h")).not.toBeNull();
    expect(screen.getByRole("link", { name: /Resume: Sample lecture/u })).not.toBeNull();

    const totals = screen.getByLabelText("Totals");
    expect(within(totals).getAllByText("5 h")).toHaveLength(2);
    expect(within(totals).getAllByText("1 h")).toHaveLength(1);
    expect(within(totals).getByText("50% of 10 h")).not.toBeNull();
    expect(within(totals).getByText("of 4.3 h planned")).not.toBeNull();
    const garden = screen.getByRole("table", { name: /Share of each subject/u });
    expect(within(garden).getByText("50% done")).not.toBeNull();
  });

  it("shows an error with a retry when the data cannot be loaded", async (): Promise<void> => {
    await renderApp("/", { dashboardGateway: new FailingGateway() });
    await waitFor((): void => {
      expect(screen.getByText("The dashboard could not be loaded")).not.toBeNull();
    });
    expect(screen.getByRole("button", { name: "Try again" })).not.toBeNull();
  });
});
