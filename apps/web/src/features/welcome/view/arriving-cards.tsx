'use client';

import type { ReactNode } from 'react';

import { pointerLight } from '@/shared/ui/pointer-light';
import { useArrive } from '@/shared/ui/use-arrive';

interface ArrivingCardsProps {
  /** What is in each card, drawn on the server. */
  readonly cards: readonly { readonly id: string; readonly content: ReactNode }[];
}

/** The four cards, arriving one after another when first seen. */
export function ArrivingCards({ cards }: ArrivingCardsProps) {
  const [list, arrive] = useArrive<HTMLUListElement>();
  return (
    <ul ref={list} className="relative grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ id, content }, index) => (
        <li
          key={id}
          data-arrive={arrive}
          style={{ '--d': `${String(index * 0.11)}s` }}
          onPointerMove={pointerLight.follow}

          className="card group relative flex flex-col p-6 transition-colors hover:border-zinc-700 hover:bg-raised"
        >
          {content}
        </li>
      ))}
    </ul>
  );
}
