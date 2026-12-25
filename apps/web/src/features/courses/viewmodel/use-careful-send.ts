'use client';

import { useRef, useState } from 'react';

import { LostAnswer } from '@/shared/api/lost-answer';
import { type ErrorCode, Problems } from '@/shared/api/problems';

export interface Attempt {
  /** What is sent, in words that differ when it does: asking again only stands for the same change. */
  readonly key: string;
  /** A form: when what was sent before turns out to have arrived, nothing more is sent, also when typed over since. */
  readonly isForm?: boolean;
  change(): Promise<unknown>;
  /** Asks for the present state, and says whether the change is in it. It throws when nothing can be asked. */
  arrived(): Promise<boolean>;
}

export type Sent =
  | { readonly outcome: 'refused'; readonly error: unknown }
  | { readonly outcome: 'busy' | 'earlier' | 'saved' | 'unsure' };

/**
 * `lost`: no answer, and the change is not there. `unchecked`: no answer, and nothing could be asked either. `earlier`:
 * what was sent before had arrived after all, and what is on the screen now was not sent.
 */
export type Trouble =
  | { readonly code: ErrorCode; readonly how: 'lost' | 'refused' | 'unchecked' }
  | { readonly code?: undefined; readonly how: 'earlier' }
  | undefined;

/**
 * One change at a time. After a lost answer the present state is asked for before anything is sent again, so that nothing
 * is made twice.
 */
export function useCarefulSend() {
  const [isPending, setIsPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const busyRef = useRef(false);
  /** A change whose answer was lost. It may yet arrive, so it is asked after once more before anything is sent. */
  const openRef = useRef<Attempt>(undefined);

  const unchecked = (attempt: Attempt, error: unknown): Sent => {
    openRef.current = attempt;
    setTrouble({ code: Problems.codeOf(error), how: 'unchecked' });
    return { outcome: 'unsure' };
  };

  /** Asks after a change whose answer was lost. Says what to answer when nothing more is to be sent. */
  const settle = async (open: Attempt, next: Attempt): Promise<Sent | undefined> => {
    let isThere: boolean;
    try {
      isThere = await open.arrived();
    } catch (error) {
      return unchecked(open, error);
    }
    openRef.current = undefined;
    if (!isThere) return undefined;
    if (open.key === next.key) return { outcome: 'saved' };
    if (next.isForm !== true) return undefined;
    setTrouble({ how: 'earlier' });
    return { outcome: 'earlier' };
  };

  const run = async (attempt: Attempt): Promise<Sent> => {
    const open = openRef.current;
    const settled = open === undefined ? undefined : await settle(open, attempt);
    if (settled !== undefined) return settled;
    try {
      await attempt.change();
      return { outcome: 'saved' };
    } catch (error) {
      if (Problems.isCancelled(error)) return { outcome: 'busy' };
      if (!new LostAnswer(error).isPossible) {
        setTrouble({ code: Problems.codeOf(error), how: 'refused' });
        return { outcome: 'refused', error };
      }
      try {
        if (await attempt.arrived()) return { outcome: 'saved' };
      } catch {
        return unchecked(attempt, error);
      }
      openRef.current = attempt;
      setTrouble({ code: Problems.codeOf(error), how: 'lost' });
      return { outcome: 'unsure' };
    }
  };

  return {
    send: async (attempt: Attempt): Promise<Sent> => {
      // A ref, not state: a second click comes before the next render.
      if (busyRef.current) return { outcome: 'busy' };
      busyRef.current = true;
      setIsPending(true);
      setTrouble(undefined);
      try {
        return await run(attempt);
      } finally {
        busyRef.current = false;
        setIsPending(false);
      }
    },
    forget: () => {
      setTrouble(undefined);
    },
    isPending,
    trouble,
  };
}
