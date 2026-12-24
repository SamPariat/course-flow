'use client';

import { useMutation, useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** Open invites first, then the rest, as the API orders them. */
export function useInvites() {
  const { people, newLinks } = useContainer();
  const invites = useQuery(people.invites());
  const revoke = useMutation({
    ...people.revokeInvite(),
    onSuccess: (_answer, { id }) => {
      newLinks.revoked(id);
    },
  });

  return {
    invites: invites.data?.invites,
    isLoading: invites.isPending,
    revoke: (id: string) => {
      revoke.mutate({ id });
    },
    revokingId: revoke.isPending ? revoke.variables.id : undefined,
    /** Asks for the list again, when it could not be loaded. */
    retry:
      invites.error === null
        ? undefined
        : () => {
            void invites.refetch();
          },
    errorCode: Problems.codeOfFailure(revoke.error ?? invites.error),
  };
}
