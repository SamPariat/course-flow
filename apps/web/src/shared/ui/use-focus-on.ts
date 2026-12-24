'use client';

import { useEffect, useRef } from 'react';

/** Moves the focus to the element each time `key` becomes something new: what changed is then what is read out. */
export function useFocusOn<Element extends HTMLElement>(key: number | string | undefined) {
  const ref = useRef<Element>(null);
  useEffect(() => {
    if (key !== undefined) ref.current?.focus();
  }, [key]);
  return ref;
}
