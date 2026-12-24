'use client';

import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { PeopleArgsSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';
import { useSettled } from '@/shared/providers/use-settled';

/** Everybody, newest first, with search and more on request. */
export function usePeopleList() {
  const { people } = useContainer();
  const [search, setSearch] = useState('');
  const asked = useSettled(search.trim());
  const list = useInfiniteQuery({ ...people.list(asked), placeholderData: keepPreviousData });

  return {
    search,
    /** Text past the API's limit is not taken. */
    setSearch: (text: string) => {
      if (PeopleArgsSchema.shape.search.safeParse(text).success) setSearch(text);
    },
    people: list.data?.pages.flatMap((page) => page.people.nodes) ?? [],
    total: list.data?.pages[0]?.people.total,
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
  };
}
