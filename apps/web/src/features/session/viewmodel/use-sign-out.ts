'use client';

import { useMutation } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** Signing out here, or on every device. */
export function useSignOut() {
  const { sessions, gate } = useContainer();
  const sign = useMutation({
    mutationFn: async (where: 'everywhere' | 'here') =>
      where === 'here' ? sessions.signOut() : sessions.signOutEverywhere(),
    onSuccess: () => {
      gate.signedOut();
    },
  });

  return {
    signOut: () => {
      sign.mutate('here');
    },
    /** `onUnanswered` is for when it may have been done although nothing says so. */
    signOutEverywhere: (onUnanswered?: () => void) => {
      sign.mutate('everywhere', {
        onError: (error) => {
          if (Problems.isUnanswered(error)) onUnanswered?.();
        },
      });
    },
    isPending: sign.isPending,
    errorCode: Problems.codeOfFailure(sign.error),
    /** Whether signing out everywhere may have been done after all. */
    isEverywhereUnanswered: sign.variables === 'everywhere' && Problems.isUnanswered(sign.error),
  };
}
