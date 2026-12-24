'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

interface GlideProps {
  readonly className: string;
  /** A line under the choice instead of a shape behind it. */
  readonly isLine?: boolean;
}

/**
 * The marker behind (or under) the chosen item of a group: it slides from the old choice to the new one. Put it first
 * inside the positioned group and mark the chosen item with `data-on`.
 */
export function Glide({ className, isLine = false }: Readonly<GlideProps>) {
  const ref = useRef<HTMLSpanElement>(null);
  const placedRef = useRef(false);
  const placeRef = useRef<(shouldSlide: boolean) => void>(null);

  useLayoutEffect(() => {
    placeRef.current = (shouldSlide) => {
      const marker = ref.current;
      const box = marker?.parentElement;
      if (marker === null || box === undefined || box === null) return;
      const chosen = box.querySelector<HTMLElement>('[data-on]');
      if (chosen === null || chosen.offsetWidth === 0) {
        marker.style.opacity = '0';
        placedRef.current = false;
        return;
      }
      // Measured on the page, so it also works when the item sits inside something else in the group.
      const a = chosen.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const x = a.left - b.left - box.clientLeft + box.scrollLeft;
      const y = a.top - b.top - box.clientTop + box.scrollTop + (isLine ? a.height - 2 : 0);
      if (!shouldSlide || !placedRef.current) marker.style.transition = 'none';
      marker.style.opacity = '1';
      marker.style.width = `${String(a.width)}px`;
      marker.style.height = isLine ? '2px' : `${String(a.height)}px`;
      marker.style.transform = `translate(${String(x)}px, ${String(y)}px)`;
      if (marker.style.transition !== '') {
        // Reading a size makes the browser apply the jump before sliding is allowed again.
        marker.dataset['width'] = String(marker.offsetWidth);
        marker.style.transition = '';
      }
      placedRef.current = true;
    };
    placeRef.current(true);
  });

  useEffect(() => {
    const box = ref.current?.parentElement;
    if (box === undefined || box === null || !('ResizeObserver' in globalThis)) return;
    const seen = new ResizeObserver(() => placeRef.current?.(false));
    seen.observe(box);
    return () => {
      seen.disconnect();
    };
  }, []);

  return (
    <span
      ref={ref}
      aria-hidden
      data-glide
      className={`glide pointer-events-none absolute top-0 left-0 opacity-0 ${className}`}
    />
  );
}
