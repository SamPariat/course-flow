'use client';

import { useSyncExternalStore } from 'react';

import { useContainer } from '@/shared/providers/container-context';

/** The links made and not yet put away, wherever on the People page or before a visit elsewhere they were made. */
export function useNewLinks() {
  const { newLinks } = useContainer();
  const subscribe = (listener: () => void) => newLinks.subscribe(listener);
  const invites = () => newLinks.invites();
  const signIns = () => newLinks.signIns();
  return {
    invites: useSyncExternalStore(subscribe, invites, invites),
    signIns: useSyncExternalStore(subscribe, signIns, signIns),
    doneInvites: () => {
      newLinks.doneInvites();
    },
    doneSignIns: () => {
      newLinks.doneSignIns();
    },
  };
}
