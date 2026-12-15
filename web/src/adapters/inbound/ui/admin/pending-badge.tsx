import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import type { IPendingCount } from "../../../../application/use-cases/admin-access";
import { useService } from "../app/container-context";
import { useHasPermission } from "../app/current-user";

/** Query key of the number of requests waiting for a decision. */
export const PENDING_COUNT_KEY = ["admin", "access-requests", "pending-count"] as const;

/**
 * Number of access requests waiting, shown beside "Access requests" in the navigation. Nothing is
 * drawn when there are none, and the request is not even made without the permission.
 *
 * @returns The badge, or nothing.
 */
export function PendingBadge(): JSX.Element | null {
  const { t } = useTranslation();
  const allowed = useHasPermission("access_requests:manage");
  const count = useService(TOKENS.countPendingRequests);
  const pending = useQuery({
    queryKey: PENDING_COUNT_KEY,
    queryFn: (): Promise<IPendingCount> => count.execute(),
    enabled: allowed,
  });
  if (pending.data === undefined || pending.data.count === 0) {
    return null;
  }
  const label = `${String(pending.data.count)}${pending.data.more ? "+" : ""}`;
  return (
    <>
      <span
        aria-hidden="true"
        className="ml-auto grid min-w-5 place-items-center rounded-full bg-accent-600 px-1.5 text-xs text-on-accent"
      >
        {label}
      </span>
      <span className="sr-only">{t("admin.requests.badge", { count: pending.data.count })}</span>
    </>
  );
}
