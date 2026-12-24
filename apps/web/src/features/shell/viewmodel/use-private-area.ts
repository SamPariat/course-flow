'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useEffectEvent, useRef } from 'react';

import { useSession } from '@/features/session/viewmodel/use-session';
import { useSignOut } from '@/features/session/viewmodel/use-sign-out';
import { Visit } from '@/features/welcome/model/visit';
import { useContainer } from '@/shared/providers/container-context';

import { ReturnAddress } from '../model/return-address';

const visit = new Visit(() => localStorage);

/**
 * Who may see the private pages, and the one place that leaves them. Somebody who came without a session is sent to sign
 * in and back here afterwards; somebody whose session ended here is not brought back.
 */
export function usePrivateArea() {
  const session = useSession();
  const { status } = session;
  const signing = useSignOut();
  const path = usePathname();
  const { page } = useContainer();
  const wasSignedInRef = useRef(false);
  const askedAtRef = useRef(path);
  const askAgain = useEffectEvent(() => {
    session.retry();
  });

  // A page that needs nothing from the API would otherwise stay up for somebody suspended or signed out elsewhere.
  useEffect(() => {
    if (askedAtRef.current === path) return;
    askedAtRef.current = path;
    askAgain();
  }, [path]);

  useEffect(() => {
    if (status === 'signed-in') {
      wasSignedInRef.current = true;
      visit.markInside();
    } else if (status === 'signed-out') {
      // The whole page is left, so nothing private stays in memory.
      page.goTo(wasSignedInRef.current ? '/sign-in' : new ReturnAddress().signIn(path, location.search));
    }
  }, [status, path, page]);

  return {
    status,
    /** Changes with the person, so that the pages of one are never carried over to the next. */
    personKey: session.viewer?.id,
    retry: () => {
      session.retry();
    },
    signOut: () => {
      signing.signOut();
    },
    isSigningOut: signing.isPending,
    signOutErrorCode: signing.errorCode,
  };
}
