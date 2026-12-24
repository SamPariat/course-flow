'use client';

import { useEffect } from 'react';

import { useContainer } from '@/shared/providers/container-context';

/**
 * Goes on once there is a reason to: to `path`, or else to where `?next=` says. Because this is an effect of the page on
 * screen, an answer that arrives after the person has gone elsewhere does not pull them back.
 */
export function useGoOn(isDue: boolean, path?: string): void {
  const { page } = useContainer();
  useEffect(() => {
    if (isDue) page.goTo(path ?? page.nextPath());
  }, [isDue, path, page]);
}
