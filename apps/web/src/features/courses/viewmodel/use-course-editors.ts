'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import { useCarefulSend } from './use-careful-send';

export interface Switches {
  readonly material: boolean;
  readonly tests: boolean;
  readonly grades: boolean;
}

/** Who helps with a course, and with what. With all three switches off a person is no longer an editor. */
export function useCourseEditors(courseId: string) {
  const { courses } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const change = useMutation(courses.setEditor());
  const list = useQuery(courses.editors(courseId));

  return {
    editors: list.data?.courseEditors,
    isLoading: list.isPending,
    errorCode: Problems.codeOfFailure(list.error),
    retry: () => {
      void list.refetch();
    },
    set: async (personId: string, { material, tests, grades }: Switches) => {
      const input = { courseId, personId, material, tests, grades };
      return careful.send({
        key: JSON.stringify(input),
        change: async () => change.mutateAsync({ input }),
        arrived: async () => {
          const { courseEditors } = await queries.query({ ...courses.editors(courseId), staleTime: 0 });
          const now = courseEditors.find(({ person }) => person.id === personId);
          return (
            (now?.material ?? false) === material &&
            (now?.tests ?? false) === tests &&
            (now?.grades ?? false) === grades
          );
        },
      });
    },
    isPending: careful.isPending,
    trouble: careful.trouble,
  };
}
