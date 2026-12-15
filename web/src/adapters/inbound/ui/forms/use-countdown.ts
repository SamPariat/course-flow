import { useEffect, useState } from "react";

/** Seconds that have passed since a countdown started. */
interface ICountdownState {
  /** The wait the countdown was started with. */
  readonly start: number | null;
  /** Whole seconds elapsed. */
  readonly elapsed: number;
}

/**
 * Counts down once a second from a number of seconds to zero.
 *
 * @param start - Seconds to wait, or null for no wait. A new value restarts the countdown.
 * @returns Seconds left (0 when done or when there is nothing to wait for).
 */
export function useCountdown(start: number | null): number {
  const [state, setState] = useState<ICountdownState>({ start, elapsed: 0 });

  useEffect((): (() => void) | undefined => {
    if (start === null || start <= 0) {
      return undefined;
    }
    const timer = setInterval((): void => {
      setState((current: ICountdownState): ICountdownState => ({
        start,
        elapsed: (current.start === start ? current.elapsed : 0) + 1,
      }));
    }, 1000);
    return (): void => {
      clearInterval(timer);
    };
  }, [start]);

  if (start === null) {
    return 0;
  }
  const elapsed = state.start === start ? state.elapsed : 0;
  return Math.max(0, start - elapsed);
}
