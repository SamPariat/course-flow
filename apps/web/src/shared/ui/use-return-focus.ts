'use client';

import { useRef } from 'react';

/**
 * Radix gives the focus back to the button that opened a window only when that button is its trigger. Ours are opened
 * from anywhere, so they remember where the focus was.
 */
export function useReturnFocus() {
  const fromRef = useRef<Element>(null);
  return {
    /** For `onOpenAutoFocus`, which runs before the focus moves into the window. */
    remember: () => {
      fromRef.current = document.activeElement;
    },
    /** For `onCloseAutoFocus`. */
    restore: (event: Event) => {
      const from = fromRef.current;
      if (!(from instanceof HTMLElement) || !from.isConnected) return;
      event.preventDefault();
      from.focus();
    },
  };
}
