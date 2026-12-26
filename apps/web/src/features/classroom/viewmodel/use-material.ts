'use client';

import { useMutation, useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import type { LibraryItem } from '../model/library-filter';

/** One note to read. */
export function useNote(id: string) {
  const { library } = useContainer();
  const options = library.note(id);
  const read = useQuery({ ...options, enabled: id !== '' && options.enabled !== false });
  const code = Problems.codeOfFailure(read.error);
  // Taken back or switched off: what was loaded before is not theirs to read any more.
  const isGone = code === 'NOT_FOUND' || code === 'INVALID_INPUT' || id === '';
  const isOff = code === 'FEATURE_OFF';
  return {
    note: isGone || isOff ? undefined : read.data?.libraryMaterial,
    isGone,
    errorCode: isGone || (!isOff && read.data !== undefined) ? undefined : code,
    retry: () => {
      void read.refetch();
    },
  };
}

/** The person's own progress with one thing. It shows their choice at once. */
export function useMaterialStatus(item: Pick<LibraryItem, 'id' | 'status'>) {
  const { library } = useContainer();
  const change = useMutation(library.setStatus(item.id));
  return {
    status: change.isPending ? change.variables.status : item.status,
    setStatus: (status: LibraryItem['status']) => {
      change.mutate({ id: item.id, status });
    },
    errorCode: Problems.codeOfFailure(change.error),
  };
}
