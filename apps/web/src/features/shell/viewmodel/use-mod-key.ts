'use client';

import { useSyncExternalStore } from 'react';

function unchanging(): () => void {
  return ignore;
}

function ignore(): void {
  // A computer does not change its keyboard while a page is open.
}

/** The command key of this computer, as it is written on it. */
export function useModKey(): string {
  return useSyncExternalStore(
    unchanging,
    () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl'),
    () => 'Ctrl',
  );
}
