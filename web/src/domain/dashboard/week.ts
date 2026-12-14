import type { IWeekDayPlan, TIsoDate } from "./types";

/** Planned and studied time added up over a week. */
export interface IWeekTotals {
  readonly plannedMinutes: number;
  readonly studiedMinutes: number;
  /** The largest single bar, used to scale the chart. */
  readonly maxMinutes: number;
  /** Position of today in the week (0 for Monday), or -1 when today is not in it. */
  readonly todayIndex: number;
}

/**
 * Adds up the week and finds today in it.
 *
 * @param days - The seven days, Monday first.
 * @param today - Today's date.
 * @returns The week's totals.
 */
export function weekTotals(days: readonly IWeekDayPlan[], today: TIsoDate): IWeekTotals {
  let plannedMinutes = 0;
  let studiedMinutes = 0;
  let maxMinutes = 0;
  for (const day of days) {
    plannedMinutes += day.plannedMinutes;
    studiedMinutes += day.studiedMinutes;
    maxMinutes = Math.max(maxMinutes, day.plannedMinutes, day.studiedMinutes);
  }
  return {
    plannedMinutes,
    studiedMinutes,
    maxMinutes,
    todayIndex: days.findIndex((day: IWeekDayPlan): boolean => day.date === today),
  };
}
