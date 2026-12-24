'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import type { ViewerFieldsFragment } from '@/shared/graphql/documents.gen';
import { useContainer } from '@/shared/providers/container-context';

import { useSessionState } from './use-session-state';

export interface Session {
  readonly status: 'signed-in' | 'signed-out' | 'unreachable' | 'waking';
  /** There while signed in. */
  readonly viewer: ViewerFieldsFragment | undefined;
  retry(): void;
}

export function useSession(): Session {
  const { viewer, gate } = useContainer();
  const session = useSessionState();
  const isSignedIn = session.data?.signedIn === true;
  const person = useQuery({ ...viewer.read(), enabled: isSignedIn });

  const id = person.data?.viewer.id;
  useEffect(() => {
    if (id !== undefined) gate.identify(id);
  }, [id, gate]);

  const retry = () => {
    void (isSignedIn ? person.refetch() : session.refetch());
  };
  const shared = { viewer: undefined, retry };

  if (session.data === undefined) return { ...shared, status: session.isFetching ? 'waking' : 'unreachable' };
  if (!isSignedIn) return { ...shared, status: 'signed-out' };
  if (person.data !== undefined) return { ...shared, status: 'signed-in', viewer: person.data.viewer };
  return { ...shared, status: person.isError && !person.isFetching ? 'unreachable' : 'waking' };
}
