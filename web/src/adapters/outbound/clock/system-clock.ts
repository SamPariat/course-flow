import type { IClock } from "../../../application/ports/i-clock";

/** `IClock` backed by the browser's system clock. */
export class SystemClock implements IClock {
  /**
   * Returns the current moment from the system clock.
   *
   * @returns A new `Date` for now.
   */
  public now(): Date {
    return new Date();
  }
}
