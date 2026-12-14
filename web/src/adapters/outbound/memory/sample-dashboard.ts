import type { IDashboardSnapshot } from "../../../domain/dashboard/types";

/**
 * Sample data for the dashboard. Every name and number here is made up so the screen can be
 * seen before the backend exists; none of it is real syllabus content or a real statistic.
 * It matches the reference screenshots' empty state: no plan running, nothing studied yet.
 */
export const SAMPLE_DASHBOARD: IDashboardSnapshot = {
  today: "2026-12-15",
  planRunning: false,
  studyDaysLeft: 0,
  subjects: [
    {
      id: "sample-1",
      name: "Sample subject 1",
      shortName: "S1",
      color: 0,
      topicCount: 8,
      workloadMinutes: 720,
      completedMinutes: 0,
    },
    {
      id: "sample-2",
      name: "Sample subject 2",
      shortName: "S2",
      color: 1,
      topicCount: 12,
      workloadMinutes: 1200,
      completedMinutes: 0,
    },
    {
      id: "sample-3",
      name: "Sample subject 3",
      shortName: "S3",
      color: 2,
      topicCount: 15,
      workloadMinutes: 1800,
      completedMinutes: 0,
    },
    {
      id: "sample-4",
      name: "Sample subject 4",
      shortName: "S4",
      color: 3,
      topicCount: 0,
      workloadMinutes: 0,
      completedMinutes: 0,
    },
    {
      id: "sample-5",
      name: "Sample subject 5",
      shortName: "S5",
      color: 4,
      topicCount: 9,
      workloadMinutes: 1080,
      completedMinutes: 0,
    },
  ],
  sessions: [],
  week: [
    { date: "2026-12-14", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-15", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-16", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-17", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-18", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-19", plannedMinutes: 0, studiedMinutes: 0 },
    { date: "2026-12-20", plannedMinutes: 0, studiedMinutes: 0 },
  ],
  upcoming: [],
  counts: { subjects: 5, resources: 1, lecturesWatched: 0, lecturesTotal: 20, questions: 500 },
  continueItem: null,
};
