import { parseIsoDate } from "../../../../domain/dashboard/dates";
import type { TIsoDate } from "../../../../domain/dashboard/types";

/**
 * Formats minutes as hours with at most one decimal, in the locale's digits and separators.
 *
 * @param minutes - Minutes.
 * @param locale - An `Intl` locale such as `hi-IN`.
 * @returns The number of hours, without a unit.
 */
export function formatHours(minutes: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(minutes / 60);
}

/**
 * Formats a whole number in the locale's digits and grouping.
 *
 * @param value - The number.
 * @param locale - An `Intl` locale.
 * @returns The formatted number.
 */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

/**
 * Formats a percentage given as 0 to 100.
 *
 * @param percent - The percentage.
 * @param locale - An `Intl` locale.
 * @returns For example `42%`.
 */
export function formatPercent(percent: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(
    percent / 100,
  );
}

/**
 * Formats an ISO date with `Intl`.
 *
 * @param iso - The date as `YYYY-MM-DD`.
 * @param locale - An `Intl` locale.
 * @param options - Which parts to show.
 * @returns The formatted date.
 */
export function formatDate(
  iso: TIsoDate,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, options).format(parseIsoDate(iso));
}

/**
 * Formats the time of a local `YYYY-MM-DDTHH:MM` string.
 *
 * @param localDateTime - The local date and time.
 * @param locale - An `Intl` locale.
 * @returns For example `9:00 am`.
 */
export function formatTime(localDateTime: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(
    new Date(localDateTime),
  );
}

/**
 * Formats an amount of rupees given as a decimal string, such as `100.00`.
 *
 * @param amount - Decimal string from the server.
 * @param locale - An `Intl` locale.
 * @returns For example `₹100` (two decimals only when there are paise).
 */
export function formatRupees(amount: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

/**
 * Formats a server timestamp (ISO 8601, UTC) in the viewer's time zone.
 *
 * @param iso - The timestamp.
 * @param locale - An `Intl` locale.
 * @returns For example `15 Dec 2026, 2:30 am`.
 */
export function formatDateTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso),
  );
}
