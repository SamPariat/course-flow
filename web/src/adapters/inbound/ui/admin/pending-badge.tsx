import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { type JSX, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import type { IAdminSummary } from "../../../../domain/account/types";
import { useService } from "../app/container-context";
import { useHasPermission } from "../app/current-user";

/** Query key of the server's navigation numbers. */
export const ADMIN_SUMMARY_KEY = ["admin", "summary"] as const;

/**
 * Number of access requests waiting, shown beside "Access requests" in the navigation. The server
 * counts them (`GET /admin/summary`); the number is read again whenever the person goes to another
 * page or returns to this window, and never kept. Nothing is drawn when there are none, and the
 * request is not made without the permission.
 *
 * @returns The badge, or nothing.
 */
export function PendingBadge(): JSX.Element | null {
  const { t } = useTranslation();
  const allowed = useHasPermission("access_requests:manage");
  const summary = useService(TOKENS.getAdminSummary);
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);
  const query = useQuery({
    queryKey: ADMIN_SUMMARY_KEY,
    queryFn: (): Promise<IAdminSummary> => summary.execute(),
    enabled: allowed,
    // Also true by default; stated because the badge relies on it.
    refetchOnWindowFocus: true,
  });
  useEffect((): void => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname;
      void queryClient.invalidateQueries({ queryKey: ADMIN_SUMMARY_KEY });
    }
  }, [pathname, queryClient]);
  const count = query.data?.pendingRequests ?? 0;
  if (count === 0) {
    return null;
  }
  return (
    <>
      <span
        aria-hidden="true"
        className="ml-auto grid min-w-5 place-items-center rounded-full bg-accent-600 px-1.5 text-xs text-on-accent"
      >
        {String(count)}
      </span>
      <span className="sr-only">{t("admin.requests.badge", { count })}</span>
    </>
  );
}
