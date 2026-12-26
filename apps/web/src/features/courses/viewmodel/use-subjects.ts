'use client';

import { useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** Every subject, for the owner. */
export function useSubjects() {
  const { courses } = useContainer();
  const list = useQuery(courses.subjects());
  return {
    subjects: list.data?.subjects,
    errorCode: Problems.codeOfFailure(list.error),
    retry: () => {
      void list.refetch();
    },
  };
}
