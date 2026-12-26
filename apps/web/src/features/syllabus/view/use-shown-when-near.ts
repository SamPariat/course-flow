'use client';

import { useEffect, useRef, useState } from 'react';

/** Far enough that what is scrolled or tabbed to is there before it is seen. */
const MARGIN = '2000px 0px';

/** Whether to draw what is inside the element: at once, or from when it is first come near. It stays drawn. */
export function useShownWhenNear<Element extends HTMLElement>(isAtOnce: boolean) {
  const ref = useRef<Element>(null);
  const [isNear, setIsNear] = useState(() => isAtOnce || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const element = ref.current;
    if (isNear || element === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setIsNear(true);
      },
      { rootMargin: MARGIN },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [isNear]);
  return { ref, isShown: isNear || isAtOnce };
}
