'use client';

import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { CourseStudentsArgsSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';
import { useSettled } from '@/shared/providers/use-settled';

import { useCarefulSend } from './use-careful-send';

/** The people a course was given to, newest first. */
export function useCourseStudents(courseId: string) {
  const { courses } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const take = useMutation(courses.take());
  const [search, setSearch] = useState('');
  const asked = useSettled(search.trim());
  const list = useInfiniteQuery({ ...courses.students(courseId, asked), placeholderData: keepPreviousData });

  return {
    search,
    /** Text past the API's limit is not taken. */
    setSearch: (text: string) => {
      if (CourseStudentsArgsSchema.shape.search.safeParse(text).success) setSearch(text);
    },
    students: list.data?.pages.flatMap((page) => page.courseStudents.nodes) ?? [],
    total: list.data?.pages[0]?.courseStudents.total,
    isLoading: list.isPending,
    hasMore: list.hasNextPage,
    isLoadingMore: list.isFetchingNextPage,
    loadMore: () => {
      if (!list.isFetchingNextPage) void list.fetchNextPage();
    },
    retry: () => {
      void list.refetch();
    },
    errorCode: Problems.codeOfFailure(list.error),
    take: async (person: { readonly id: string; readonly email: string }) =>
      careful.send({
        key: person.id,
        change: async () => take.mutateAsync({ courseId, personId: person.id }),
        arrived: async () => {
          const found = await queries.infiniteQuery({ ...courses.students(courseId, person.email), staleTime: 0 });
          return found.pages.every((page) => page.courseStudents.nodes.every(({ id }) => id !== person.id));
        },
      }),
    isTaking: careful.isPending,
    trouble: careful.trouble,
  };
}
