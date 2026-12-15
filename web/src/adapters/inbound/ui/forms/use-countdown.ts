import { useEffect, useState } from "react";

/**
 * Counts down once a second from a number of seconds to zero.
 *
 * @param start - Seconds to wait, or null for no wait. A new value restarts the countdown.
 * @returns Seconds left (0 when done or when there is nothing to wait for).
 */
export function useCountdown(start: number | null): number {
  const [left, setLeft] = useState<number>(start ?? 0);

  useEffect((): (() => void) | undefined => {
    setLeft(start ?? 0);
    if (start === null || start <= 0) {
      return undefined;
    }
    const timer = setInterval((): void => {
      setLeft((current: number): number => Math.max(0, current - 1));
    }, 1000);
    return (): void => {
      clearInterval(timer);
    };
  }, [start]);

  return left;
}
