import { useCallback, useEffect, useState } from "react";

import { TOKENS } from "../../../../application/services";
import { StudyTimer } from "../../../../domain/timer/study-timer";
import { useService } from "../app/container-context";

/** What the UI needs from the study timer. */
export interface IStudyTimerView {
  /** Whether it is counting. */
  readonly running: boolean;
  /** Whether it shows any time (running or paused). */
  readonly hasTime: boolean;
  /** Elapsed milliseconds as of the last tick. */
  readonly elapsedMs: number;
  /** Starts or resumes. */
  readonly start: () => void;
  /** Pauses and keeps the time. */
  readonly pause: () => void;
  /** Back to zero. */
  readonly reset: () => void;
}

/**
 * Local study timer. It lives in memory only: it is gone on reload, by design.
 *
 * @returns The timer state and its controls.
 */
export function useStudyTimer(): IStudyTimerView {
  const clock = useService(TOKENS.clock);
  const [timer, setTimer] = useState<StudyTimer>(StudyTimer.idle());
  const [nowMs, setNowMs] = useState<number>(clock.now().getTime());
  const running = timer.running;

  useEffect((): (() => void) | undefined => {
    if (!running) {
      return undefined;
    }
    const id = window.setInterval((): void => {
      setNowMs(clock.now().getTime());
    }, 1000);
    return (): void => {
      window.clearInterval(id);
    };
  }, [running, clock]);

  const start = useCallback((): void => {
    const now = clock.now().getTime();
    setNowMs(now);
    setTimer((current: StudyTimer): StudyTimer => current.start(now));
  }, [clock]);
  const pause = useCallback((): void => {
    const now = clock.now().getTime();
    setNowMs(now);
    setTimer((current: StudyTimer): StudyTimer => current.pause(now));
  }, [clock]);
  const reset = useCallback((): void => {
    setTimer((current: StudyTimer): StudyTimer => current.reset());
  }, []);

  return {
    running,
    hasTime: timer.hasTime(nowMs),
    elapsedMs: timer.elapsedMs(nowMs),
    start,
    pause,
    reset,
  };
}
