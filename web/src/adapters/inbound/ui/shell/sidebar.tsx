import { Link } from "@tanstack/react-router";
import { Sprout } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { PendingBadge } from "../admin/pending-badge";
import { useCurrentUser } from "../app/current-user";
import { Kbd } from "../design-system/kbd";
import {
  type INavGroup,
  type INavItem,
  NAV_GROUPS,
  NAV_ITEMS,
  visibleItems,
} from "../navigation/nav-items";
import { SaveStateCard } from "./save-state";

const LINK =
  "group flex min-h-8 items-center gap-3 rounded-lg border border-transparent px-3 text-sm text-ink-2 no-underline hover:bg-raised hover:text-ink data-[status=active]:border-accent-500/60 data-[status=active]:bg-accent-900 data-[status=active]:text-ink data-[status=active]:shadow-[inset_3px_0_0_var(--color-accent-500)]";

/**
 * Fixed left sidebar (from the md breakpoint up): brand, grouped navigation and the save state.
 *
 * @returns The sidebar.
 */
export function Sidebar(): JSX.Element {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const visible = visibleItems(NAV_ITEMS, me.permissions);

  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-sidebar flex-col border-r border-line bg-panel md:flex">
      <div className="flex h-topbar items-center gap-2 px-6">
        <Sprout aria-hidden="true" className="size-5 text-good" />
        <span className="font-serif text-lg whitespace-nowrap text-ink">{t("app.name")}</span>
      </div>
      <nav aria-label={t("nav.primary")} className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group: INavGroup): JSX.Element | null => {
          const items = visible.filter((item: INavItem): boolean => item.group === group.id);
          if (items.length === 0) {
            return null;
          }
          return (
            <section key={group.id} className="mt-3">
              <h2 className="px-3 pb-1 text-xs font-normal text-ink-3">{t(group.labelKey)}</h2>
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {items.map((item: INavItem): JSX.Element => (
                  <li key={item.to}>
                    <Link to={item.to} activeOptions={{ exact: item.to === "/" }} className={LINK}>
                      <item.icon aria-hidden="true" className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1">{t(item.labelKey)}</span>
                      {item.to === "/admin/access-requests" ? <PendingBadge /> : null}
                      <span
                        aria-hidden="true"
                        className="hidden gap-1 group-data-[status=active]:flex"
                      >
                        <Kbd>G</Kbd>
                        <Kbd>{item.shortcut.toUpperCase()}</Kbd>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </nav>
      <div className="p-3">
        <SaveStateCard />
      </div>
    </aside>
  );
}
