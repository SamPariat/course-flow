'use client';

import { useEffect, useRef } from 'react';

/**
 * Keeps a form in step with what is saved. A field nobody touched takes a value that changed elsewhere, so that it is not
 * taken for a change of this person's; a field they typed in keeps what they typed.
 */
export function useFollow<Values extends Readonly<Record<string, string>>>(
  saved: Values,
  typed: () => Values,
  set: (field: keyof Values & string, value: string) => void,
): void {
  const beforeRef = useRef(saved);
  const mark = JSON.stringify(saved);
  useEffect(() => {
    const before = beforeRef.current;
    beforeRef.current = saved;
    const now = typed();
    for (const [field, value] of Object.entries(saved)) {
      if (now[field] === before[field] && value !== before[field]) set(field, value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- `mark` stands for the others, which are new on every render.
  }, [mark]);
}
