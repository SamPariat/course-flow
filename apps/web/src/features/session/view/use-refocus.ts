'use client';

import { useEffect, useRef } from 'react';

/** Moves the focus to the input inside the element each time `times` grows. */
export function useRefocus(times: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (times > 0) ref.current?.querySelector('input')?.focus();
  }, [times]);
  return ref;
}
