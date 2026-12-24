'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** After moving to another page, puts the focus on its content, so a keyboard or screen reader starts there. */
export function useFocusOnPageChange(): void {
  const path = usePathname();
  const lastRef = useRef(path);
  useEffect(() => {
    if (lastRef.current === path) return;
    lastRef.current = path;
    document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true });
  }, [path]);
}

/** The page's name, once its heading has scrolled out of sight. */
export function usePassedTitle(): string {
  const path = usePathname();
  const [passed, setPassed] = useState({ path: '', title: '' });
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const heading = document.querySelector('main h1');
      const box = heading?.getBoundingClientRect();
      const isGone = box !== undefined && box.height > 2 && box.bottom < 60;
      setPassed({ path, title: isGone ? (heading?.textContent.trim() ?? '') : '' });
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(look);
    };
    // The same moment as the old app: when the heading passes under the bar.
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [path]);
  return passed.path === path ? passed.title : '';
}
