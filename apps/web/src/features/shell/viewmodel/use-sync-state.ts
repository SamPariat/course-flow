'use client';

import { useIsMutating } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  const listeners = new AbortController();
  addEventListener('online', onChange, { signal: listeners.signal });
  addEventListener('offline', onChange, { signal: listeners.signal });
  return () => {
    listeners.abort();
  };
}

/** Whether changes are in the account. */
export function useSyncState(): 'offline' | 'synced' | 'syncing' {
  const saving = useIsMutating();
  const isOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (!isOnline) return 'offline';
  return saving > 0 ? 'syncing' : 'synced';
}
