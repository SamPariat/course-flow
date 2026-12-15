import { Navigate } from "@tanstack/react-router";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useCurrentUser } from "../app/current-user";
import { EmptyState } from "../design-system/empty-state";
import { type INavItem, NAV_ITEMS, visibleItems } from "../navigation/nav-items";

/**
 * `/admin` has no screen of its own: it goes to the first admin screen this person may open.
 *
 * @returns A redirect, or a "not allowed" message when there is none.
 */
export function AdminHome(): JSX.Element {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const first = visibleItems(NAV_ITEMS, me.permissions).find((item: INavItem): boolean =>
    item.to.startsWith("/admin/"),
  );
  if (first === undefined) {
    return (
      <EmptyState title={t("admin.forbidden.title")} description={t("admin.forbidden.body")} />
    );
  }
  return <Navigate to={first.to} replace />;
}
