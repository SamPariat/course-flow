'use client';

import type { ReactNode } from 'react';

import { useArrive } from '@/shared/ui/use-arrive';

/** The numbered steps, whose lines are drawn when first seen. */
export function DrawnSteps({ children }: { readonly children: ReactNode }) {
  const [list, drawn] = useArrive<HTMLOListElement>();
  return (
    <ol ref={list} data-draw={drawn} className="steps mt-10 grid gap-8 md:grid-cols-3">
      {children}
    </ol>
  );
}
