'use client';

import { useSessionState } from './use-session-state';
import { useWaking } from './use-waking';

/** For the pages that open a way in: waits for the API, and says whether somebody is already here. */
export function useAwake() {
  const session = useSessionState();
  const waking = useWaking({
    isReady: session.data !== undefined,
    isFetching: session.isFetching,
    retry: () => {
      void session.refetch();
    },
  });

  return {
    ...waking,
    isAwake: session.data !== undefined,
    isSignedIn: session.data?.signedIn === true,
  };
}
