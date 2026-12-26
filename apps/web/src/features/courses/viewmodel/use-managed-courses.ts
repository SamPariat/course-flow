'use client';

import { useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** The courses Admin shows: every one for the owner, and an editor's own. */
export function useManagedCourses() {
  const { courses } = useContainer();
  const list = useQuery(courses.managed());
  return {
    courses: list.data?.managedCourses,
    isLoading: list.isPending,
    errorCode: Problems.codeOfFailure(list.error),
    retry: () => {
      void list.refetch();
    },
  };
}

export type ManagedCourse = NonNullable<ReturnType<typeof useManagedCourses>['courses']>[number];
