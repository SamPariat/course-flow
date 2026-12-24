'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import { useSessionState } from '@/features/session/viewmodel/use-session-state';

import { OldAddress } from '../model/old-address';
import { Visit } from '../model/visit';

export const SECTIONS = ['home', 'features', 'how', 'about'] as const;

export type Section = (typeof SECTIONS)[number];

const visit = new Visit(() => localStorage);

/** Nothing tells the page that it has been inside since it was opened. */
function unchanging(): () => void {
  return ignore;
}

function ignore(): void {
  // There was nothing to listen to.
}

/** Whether this browser has been inside, to word the main buttons. The built page words them for a first visit. */
export function useHasBeenInside(): boolean {
  return useSyncExternalStore(
    unchanging,
    () => visit.hasBeenInside(),
    () => false,
  );
}

/** Where the primary buttons lead. Sign in, until somebody is known to be signed in: the built page says so. */
export function useWayIn() {
  const isSignedIn = useSessionState().data?.signedIn === true;
  return { isSignedIn, href: isSignedIn ? '/dashboard' : '/sign-in' };
}

/** Which part of the page is in view, for the underline in the menu. */
export function useCurrentSection(): Section {
  const [current, setCurrent] = useState<Section>('home');
  useEffect(() => {
    const update = () => {
      // The last one to have passed the line, by where it stands on the page (the menu lists them in another order).
      let at: Section = 'home';
      let nearest = -Infinity;
      for (const id of SECTIONS) {
        const top = id === 'home' ? undefined : document.querySelector(`#${id}`)?.getBoundingClientRect().top;
        if (top === undefined || top > window.innerHeight * 0.25 || top <= nearest) continue;
        at = id;
        nearest = top;
      }
      setCurrent(at);
    };
    const first = requestAnimationFrame(update);
    // eslint-disable-next-line unicorn/prefer-observer-apis -- Which section passed the line last needs where each one stands.
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener('scroll', update);
    };
  }, []);
  return current;
}

/** Sends an old `#/…` address to where that screen is now, without leaving the old one in the history. */
export function useOldAddressRedirect(): void {
  useEffect(() => {
    const follow = () => {
      const target = new OldAddress(location.hash).target();
      if (target !== undefined) location.replace(target);
    };
    follow();
    addEventListener('hashchange', follow);
    return () => {
      removeEventListener('hashchange', follow);
    };
  }, []);
}
