import {
  type InfiniteData,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { useMemo } from "react";

import type { IPage } from "../../../../domain/account/types";

const FIRST_PAGE: string | null = null;

/** What TanStack Query hands the page fetcher. */
interface IPageParamArg {
  /** Cursor of the page to read, or null for the first. */
  readonly pageParam: string | null;
}

/** A list read page by page, with the rows of every loaded page joined. */
export interface ICursorList<TItem> {
  /** The underlying query, for loading and error states and `fetchNextPage`. */
  readonly query: UseInfiniteQueryResult<InfiniteData<IPage<TItem>, string | null>>;
  /** The rows of every loaded page, in order. */
  readonly rows: TItem[];
}

/**
 * Reads a cursor-paginated list; the next page is fetched when the screen asks for it.
 *
 * @param queryKey - Key that includes everything the request depends on, such as a filter.
 * @param fetchPage - Reads one page by cursor (null for the first).
 * @returns The query and the joined rows.
 */
export function useCursorList<TItem>(
  queryKey: readonly unknown[],
  fetchPage: (cursor: string | null) => Promise<IPage<TItem>>,
): ICursorList<TItem> {
  const query = useInfiniteQuery<
    IPage<TItem>,
    Error,
    InfiniteData<IPage<TItem>, string | null>,
    readonly unknown[],
    string | null
  >({
    queryKey,
    queryFn: ({ pageParam }: IPageParamArg): Promise<IPage<TItem>> => fetchPage(pageParam),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last: IPage<TItem>): string | undefined => last.nextCursor ?? undefined,
  });
  const rows = useMemo(
    (): TItem[] =>
      query.data?.pages.flatMap((page: IPage<TItem>): readonly TItem[] => page.items) ?? [],
    [query.data],
  );
  return { query, rows };
}
