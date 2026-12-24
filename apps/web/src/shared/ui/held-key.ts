import type { KeyboardEvent } from 'react';

/**
 * For `onKeyDownCapture`, on what a press opens and what has the focus afterwards. A key held down sends the press again
 * and again, and the repeat would answer a question nobody has read, or pick from a menu nobody has seen.
 */
export function ignoreHeldKey(event: KeyboardEvent): void {
  if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  event.stopPropagation();
}
