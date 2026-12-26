'use client';

import { useCallback, useEffect, useRef } from 'react';

/** Two seconds: a question takes a moment to go. */
const FRAMES = 120;

/** A question that is closing still holds the focus, and would take it back. */
const isAsked = (element: Element) => element.closest('[role="alertdialog"]') !== null;

/**
 * For a change that takes the focused control away: moves the focus to what `find` gives, once there is no question
 * open and it is there. It gives up as soon as something else is given the focus.
 */
export function useLostFocus() {
  const stopRef = useRef<() => void>(null);
  useEffect(
    () => () => {
      stopRef.current?.();
    },
    [],
  );
  return useCallback((find: () => HTMLElement | null | undefined) => {
    stopRef.current?.();
    let left = FRAMES;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('focusin', moved);
    };
    const moved = ({ target }: FocusEvent) => {
      if (target instanceof Element && !isAsked(target)) stop();
    };
    const attempt = () => {
      const active = document.activeElement;
      if (active === null || !isAsked(active)) {
        if (active !== null && active !== document.body) {
          stop();
          return;
        }
        const target = find();
        if (target !== null && target !== undefined) {
          stop();
          target.focus();
          return;
        }
      }
      left -= 1;
      if (left > 0) frame = requestAnimationFrame(attempt);
      else stop();
    };
    document.addEventListener('focusin', moved);
    frame = requestAnimationFrame(attempt);
    stopRef.current = stop;
  }, []);
}
