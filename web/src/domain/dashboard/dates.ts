import type { TIsoDate } from "./types";

/**
 * Turns a `YYYY-MM-DD` date into a local `Date` at midnight, so no time zone shifts the day.
 *
 * @param iso - The date.
 * @returns The local date.
 * @throws {Error} When the text is not a `YYYY-MM-DD` date.
 */
export function parseIsoDate(iso: TIsoDate): Date {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso);
  if (parts === null) {
    throw new Error(`Not an ISO date: ${iso}`);
  }
  return new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
}
