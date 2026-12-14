/** Which greeting to show. */
export type TGreeting = "morning" | "afternoon" | "evening" | "late";

/**
 * Picks the greeting for the hour of the day.
 *
 * @param hour - Hour from 0 to 23, in the student's local time.
 * @returns `late` from 22:00 to 04:59, then morning, afternoon and evening.
 */
export function greetingFor(hour: number): TGreeting {
  if (hour >= 5 && hour < 12) {
    return "morning";
  }
  if (hour >= 12 && hour < 17) {
    return "afternoon";
  }
  if (hour >= 17 && hour < 22) {
    return "evening";
  }
  return "late";
}
