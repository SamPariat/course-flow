'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';

import { Problems } from '@/shared/api/problems';

/**
 * A change that carries a password. TanStack Query keeps what a mutation is called with, so this one is called with
 * nothing: what was typed is held here, and only until the answer is there.
 */
export function useSecretSend<Typed>(send: (typed: Typed) => Promise<void>, onSuccess: () => void) {
  const heldRef = useRef<{ readonly typed: Typed }>(undefined);
  const underWayRef = useRef<Promise<void>>(undefined);
  const mutation = useMutation({
    mutationFn: async () => {
      if (heldRef.current !== undefined) await send(heldRef.current.typed);
    },
    onSuccess,
    gcTime: 0,
  });

  const run = async (typed: Typed) => {
    heldRef.current = { typed };
    try {
      await mutation.mutateAsync();
    } finally {
      heldRef.current = undefined;
      underWayRef.current = undefined;
    }
  };

  return {
    /** A second call while one is under way gets the answer of the first. */
    send: async (typed: Typed) => {
      underWayRef.current ??= run(typed);
      return underWayRef.current;
    },
    isDone: mutation.isSuccess,
    error: mutation.error,
    errorCode: Problems.codeOfFailure(mutation.error),
    retryAfter: Problems.retryAfterOf(mutation.error),
  };
}
