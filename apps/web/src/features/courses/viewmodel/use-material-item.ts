'use client';

import { useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** A note with its text, read anew each time it is opened: what is changed must be what is there now. */
export function useMaterialItem(id: string) {
  const { material } = useContainer();
  const read = useQuery({ ...material.item(id), staleTime: 0, refetchOnMount: 'always' });

  return {
    item: read.isFetchedAfterMount ? read.data?.materialItem : undefined,
    errorCode: Problems.codeOfFailure(read.error),
    retry: () => {
      void read.refetch();
    },
  };
}

export type MaterialText = NonNullable<ReturnType<typeof useMaterialItem>['item']>;
