import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "../design-system/button";
import { EmptyState } from "../design-system/empty-state";
import { ErrorNotice } from "../forms/error-notice";

/** Props for `ListStatus`. */
export interface IListStatusProps {
  /** The list's query. */
  readonly query: Pick<
    UseInfiniteQueryResult,
    | "isPending"
    | "isError"
    | "error"
    | "hasNextPage"
    | "isFetchingNextPage"
    | "fetchNextPage"
    | "refetch"
  >;
  /** How many rows are loaded. */
  readonly count: number;
  /** Translation-ready text for an empty list. */
  readonly emptyTitle: string;
}

/**
 * What goes with a list: a loading line, an error with retry, the empty state and the
 * "Load more" button that fetches the next page.
 *
 * @param props - The query, the row count and the empty text.
 * @returns The status elements.
 */
export function ListStatus(props: IListStatusProps): JSX.Element {
  const { query, count, emptyTitle } = props;
  const { t } = useTranslation();
  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-ink-2">
        {t("admin.loading")}
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorNotice error={query.error} />
        <Button
          onClick={(): void => {
            void query.refetch();
          }}
        >
          {t("errors.retry")}
        </Button>
      </div>
    );
  }
  return (
    <>
      {count === 0 ? <EmptyState title={emptyTitle} /> : null}
      {query.hasNextPage ? (
        <Button
          className="self-start"
          disabled={query.isFetchingNextPage}
          onClick={(): void => {
            void query.fetchNextPage();
          }}
        >
          {query.isFetchingNextPage ? t("admin.loading") : t("admin.loadMore")}
        </Button>
      ) : null}
    </>
  );
}
