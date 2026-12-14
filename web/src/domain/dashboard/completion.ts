import type { ISubjectWorkload, TSubjectColor } from "./types";

/**
 * Computes how much of a workload is done.
 *
 * @param completedMinutes - Minutes already done.
 * @param workloadMinutes - Minutes in the whole workload.
 * @returns A whole percentage from 0 to 100, or null when there is no workload to measure.
 */
export function completionPercent(
  completedMinutes: number,
  workloadMinutes: number,
): number | null {
  if (workloadMinutes <= 0) {
    return null;
  }
  const ratio = Math.min(Math.max(completedMinutes, 0), workloadMinutes) / workloadMinutes;
  return Math.round(ratio * 100);
}

/** One subject's dot in the garden. */
export interface IGardenPoint {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly color: TSubjectColor;
  /** 0 to 100, or null for a subject with no workload (shown as a seed). */
  readonly percent: number | null;
}

/**
 * Turns subjects into garden dots: a subject with no topics or no minutes has no workload.
 *
 * @param subjects - The student's subjects.
 * @returns One point per subject, in the same order.
 */
export function gardenPoints(subjects: readonly ISubjectWorkload[]): readonly IGardenPoint[] {
  return subjects.map((subject: ISubjectWorkload): IGardenPoint => ({
    id: subject.id,
    name: subject.name,
    shortName: subject.shortName,
    color: subject.color,
    percent:
      subject.topicCount > 0
        ? completionPercent(subject.completedMinutes, subject.workloadMinutes)
        : null,
  }));
}

/** Workload added up over all subjects that have one. */
export interface IWorkloadTotals {
  readonly workloadMinutes: number;
  readonly completedMinutes: number;
  readonly remainingMinutes: number;
  /** Overall completion, or null when nothing has a workload. */
  readonly percent: number | null;
  /** Subjects that have a workload. */
  readonly subjectsWithWorkload: number;
}

/**
 * Adds up workload over subjects. Done time above a subject's workload is not counted twice.
 *
 * @param subjects - The student's subjects.
 * @returns The totals.
 */
export function workloadTotals(subjects: readonly ISubjectWorkload[]): IWorkloadTotals {
  let workloadMinutes = 0;
  let completedMinutes = 0;
  let subjectsWithWorkload = 0;
  for (const subject of subjects) {
    if (subject.topicCount > 0 && subject.workloadMinutes > 0) {
      subjectsWithWorkload += 1;
      workloadMinutes += subject.workloadMinutes;
      completedMinutes += Math.min(Math.max(subject.completedMinutes, 0), subject.workloadMinutes);
    }
  }
  return {
    workloadMinutes,
    completedMinutes,
    remainingMinutes: workloadMinutes - completedMinutes,
    percent: completionPercent(completedMinutes, workloadMinutes),
    subjectsWithWorkload,
  };
}

/**
 * Spreads the remaining workload over the study days that are left.
 *
 * @param remainingMinutes - Minutes still to do.
 * @param studyDaysLeft - Study days left in the running plan.
 * @returns Minutes needed per study day, or null when no plan has days left.
 */
export function neededPerStudyDayMinutes(
  remainingMinutes: number,
  studyDaysLeft: number,
): number | null {
  return studyDaysLeft > 0 ? Math.ceil(remainingMinutes / studyDaysLeft) : null;
}
