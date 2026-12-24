'use client';

import { queryOptions, useQuery } from '@tanstack/react-query';

import { SessionCache } from '@/shared/api/session-cache';
import { useContainer } from '@/shared/providers/container-context';

/** The answer to `GET /session`, which everything private waits for. */
export function useSessionState() {
  const { sessions, gate } = useContainer();
  return useQuery(
    queryOptions({
      // One session for the app, under the one key the cache knows.
      queryKey: SessionCache.key,
      queryFn: async ({ signal }) => {
        const state = await sessions.read(signal);
        gate.observe(state);
        return state;
      },
    }),
  );
}
