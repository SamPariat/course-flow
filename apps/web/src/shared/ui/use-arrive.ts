'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';

import { motion } from './motion';

/**
 * Tells an element when it first comes into view: `data-arrive` (or another attribute) goes from "wait" to "go". Only
 * motion.css on Full makes anything of "wait", so without JavaScript or with animations off nothing is hidden.
 */
export function useArrive<T extends HTMLElement>(): readonly [RefObject<T | null>, 'wait' | 'go'] {
  const ref = useRef<T>(null);
  const [state, setState] = useState<'wait' | 'go'>('wait');
  useEffect(() => {
    const element = ref.current;
    if (element === null || state === 'go') return;
    if (motion.level() !== 'full' || !('IntersectionObserver' in globalThis)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Only the browser knows the level of motion.
      setState('go');
      return;
    }
    const seen = new IntersectionObserver(
      (hits) => {
        if (hits.some((hit) => hit.isIntersecting)) setState('go');
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    seen.observe(element);
    return () => {
      seen.disconnect();
    };
  }, [state]);
  return [ref, state];
}
