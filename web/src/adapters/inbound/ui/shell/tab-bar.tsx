import { Link, useLocation } from "@tanstack/react-router";
import { Ellipsis } from "lucide-react";
import { type JSX, useState } from "react";
import { useTranslation } from "react-i18next";

import { PendingBadge } from "../admin/pending-badge";
import { useCurrentUser } from "../app/current-user";
import { Dialog } from "../design-system/dialog";
import {
  type INavItem,
  isTabActive,
  type ITabItem,
  NAV_ITEMS,
  TAB_ITEMS,
  visibleItems,
} from "../navigation/nav-items";
import { LanguageSwitch } from "./language-switch";

const TAB =
  "flex min-h-target min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[0.6875rem] text-ink-2 no-underline hover:text-ink";

/**
 * Phone navigation: four fixed tabs and a More button that opens a sheet with every other
 * screen and the language switch. Hidden from the md breakpoint up, where the sidebar takes over.
 *
 * @returns The tab bar and its sheet.
 */
export function TabBar(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState<boolean>(false);
  const tabTargets = new Set<string>(TAB_ITEMS.map((tab: ITabItem): string => tab.to));
  const me = useCurrentUser();
  const extras = visibleItems(NAV_ITEMS, me.permissions).filter(
    (item: INavItem): boolean => !tabTargets.has(item.to),
  );
  const moreActive = !TAB_ITEMS.some((tab: ITabItem): boolean => isTabActive(tab, pathname));

  return (
    <>
      <nav
        aria-label={t("nav.tabs")}
        className="fixed inset-x-0 bottom-statusbar z-30 grid h-tabbar grid-cols-5 items-center border-t border-line bg-panel px-1 md:hidden"
      >
        {TAB_ITEMS.map((tab: ITabItem): JSX.Element => {
          const active = isTabActive(tab, pathname);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? "page" : undefined}
              className={TAB}
            >
              <span
                className={`grid h-7 w-12 place-items-center rounded-full ${active ? "bg-accent-900 text-ink" : ""}`}
              >
                <tab.icon aria-hidden="true" className="size-5" />
              </span>
              <span className="truncate">{t(tab.labelKey)}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={(): void => {
            setMoreOpen(true);
          }}
          className={`${TAB} cursor-pointer border-0 bg-transparent`}
        >
          <span
            className={`grid h-7 w-12 place-items-center rounded-full ${moreActive ? "bg-accent-900 text-ink" : ""}`}
          >
            <Ellipsis aria-hidden="true" className="size-5" />
          </span>
          <span className="truncate">{t("nav.tabMore")}</span>
        </button>
      </nav>
      <Dialog
        open={moreOpen}
        onOpenChange={setMoreOpen}
        title={t("nav.moreTitle")}
        description={t("nav.moreDescription")}
        closeLabel={t("nav.close")}
        placement="bottom"
      >
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {extras.map((item: INavItem): JSX.Element => (
            <li key={item.to}>
              <Link
                to={item.to}
                onClick={(): void => {
                  setMoreOpen(false);
                }}
                className="flex min-h-target items-center gap-3 rounded-lg px-3 text-sm text-ink no-underline hover:bg-raised data-[status=active]:bg-accent-900"
              >
                <item.icon aria-hidden="true" className="size-4 text-ink-2" />
                {t(item.labelKey)}
                {item.to === "/admin/access-requests" ? <PendingBadge /> : null}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-sm text-ink-2">{t("language.label")}</span>
          <LanguageSwitch />
        </div>
      </Dialog>
    </>
  );
}
