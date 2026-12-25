'use client';

import { useEffect, useEffectEvent, useState } from 'react';

interface Start {
  readonly isReady: boolean;
  readonly isFetching: boolean;
  retry(): void;
}

/** The free API sleeps when unused. This long is waited before it is said to be unreachable. */
const PATIENCE_MS = 60_000;
const RETRY_AFTER_MS = 3000;
/** When the words change. */
const LATER_MS = [5000, 20_000, 45_000];

/** How long the API has been waking up, asking again while there is still hope. */
export function useWaking(start: Start) {
  const { isReady, isFetching } = start;
  const [since, setSince] = useState(() => Date.now());
  const [now, setNow] = useState(since);
  const [isRetried, setIsRetried] = useState(false);
  const elapsed = now - since;
  const isHopeful = elapsed < PATIENCE_MS;
  const askAgain = useEffectEvent(() => {
    start.retry();
  });

  useEffect(() => {
    if (isReady) return;
    const clock = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(clock);
    };
  }, [isReady]);

  useEffect(() => {
    if (isReady || isFetching || !isHopeful) return;
    const timer = setTimeout(() => {
      askAgain();
    }, RETRY_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isReady, isFetching, isHopeful]);

  return {
    /** 0 to 3, the longer the higher. */
    stage: LATER_MS.filter((later) => elapsed >= later).length,
    isUnreachable: !isReady && !isFetching && !isHopeful,
    /** Somebody pressed the button, which went away with that. So the focus has to be put somewhere. */
    isRetried,
    retry: () => {
      setIsRetried(true);
      const restarted = Date.now();
      setSince(restarted);
      setNow(restarted);
      start.retry();
    },
  };
}
