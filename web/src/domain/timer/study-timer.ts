/** Immutable stopwatch for a study session. Every change returns a new timer. */
export class StudyTimer {
  private constructor(
    private readonly accumulatedMs: number,
    private readonly startedAtMs: number | null,
  ) {}

  /**
   * Creates a stopped timer at zero.
   *
   * @returns A new idle timer.
   */
  public static idle(): StudyTimer {
    return new StudyTimer(0, null);
  }

  /**
   * Tells whether the timer is counting.
   *
   * @returns True while running.
   */
  public get running(): boolean {
    return this.startedAtMs !== null;
  }

  /**
   * Tells whether the timer has any time on it, running or paused.
   *
   * @param nowMs - The current time in milliseconds.
   * @returns True when elapsed time is above zero.
   */
  public hasTime(nowMs: number): boolean {
    return this.elapsedMs(nowMs) > 0;
  }

  /**
   * Starts or resumes counting. Does nothing when already running.
   *
   * @param nowMs - The current time in milliseconds.
   * @returns The running timer.
   */
  public start(nowMs: number): StudyTimer {
    return this.running ? this : new StudyTimer(this.accumulatedMs, nowMs);
  }

  /**
   * Stops counting and keeps the elapsed time.
   *
   * @param nowMs - The current time in milliseconds.
   * @returns The paused timer.
   */
  public pause(nowMs: number): StudyTimer {
    return new StudyTimer(this.elapsedMs(nowMs), null);
  }

  /**
   * Returns the timer to zero and stopped.
   *
   * @returns A new idle timer.
   */
  public reset(): StudyTimer {
    return StudyTimer.idle();
  }

  /**
   * Computes the time counted so far.
   *
   * @param nowMs - The current time in milliseconds.
   * @returns Elapsed milliseconds, never negative.
   */
  public elapsedMs(nowMs: number): number {
    const running = this.startedAtMs === null ? 0 : nowMs - this.startedAtMs;
    return Math.max(0, this.accumulatedMs + running);
  }
}

/**
 * Formats elapsed time as `H:MM:SS` (or `MM:SS` under an hour) with locale digits.
 *
 * @param ms - Elapsed milliseconds.
 * @param locale - An `Intl` locale such as `hi-IN`.
 * @returns The clock text.
 */
export function formatClock(ms: number, locale: string): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const two = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false });
  const one = new Intl.NumberFormat(locale, { useGrouping: false });
  const tail = `${two.format(minutes)}:${two.format(seconds)}`;
  return hours > 0 ? `${one.format(hours)}:${tail}` : tail;
}
