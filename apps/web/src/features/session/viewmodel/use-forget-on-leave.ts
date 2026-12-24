'use client';

import { useEffect, useEffectEvent } from 'react';

/**
 * Takes secrets out of a form when the page is left. A browser may keep the page as it was, and show it again on Back to
 * whoever is at the screen then.
 */
export function useForgetOnLeave(forget: () => void): void {
  const onLeave = useEffectEvent(forget);
  useEffect(() => {
    const left = () => {
      onLeave();
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) onLeave();
    };
    addEventListener('pagehide', left);
    addEventListener('pageshow', shown);
    return () => {
      removeEventListener('pagehide', left);
      removeEventListener('pageshow', shown);
    };
  }, []);
}
