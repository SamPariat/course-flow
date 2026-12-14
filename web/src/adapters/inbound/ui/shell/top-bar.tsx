import { Link } from "@tanstack/react-router";
import { Command as CommandIcon, Keyboard, Search, Sprout } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { IconButton } from "../design-system/icon-button";
import { Kbd } from "../design-system/kbd";
import { Breadcrumb } from "./breadcrumb";
import { LanguageSwitch } from "./language-switch";

/** Props for `TopBar`. */
export interface ITopBarProps {
  /** Opens the command palette. */
  readonly onOpenPalette: () => void;
  /** Opens the keyboard shortcuts list. */
  readonly onOpenShortcuts: () => void;
}

/**
 * Top bar: breadcrumb on the left, the search field in the middle, icon buttons and the
 * language switch on the right. On a phone the brand mark replaces the breadcrumb.
 *
 * @param props - Handlers for the palette and the shortcuts list.
 * @returns The top bar.
 */
export function TopBar(props: ITopBarProps): JSX.Element {
  const { onOpenPalette, onOpenShortcuts } = props;
  const { t } = useTranslation();

  return (
    <header className="sticky top-0 z-20 flex h-topbar items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur md:grid md:grid-cols-[1fr_minmax(0,32rem)_1fr] md:gap-4 md:px-6">
      <Link
        to="/"
        aria-label={t("app.name")}
        className="grid size-9 shrink-0 place-items-center rounded-md text-good max-md:size-target md:hidden"
      >
        <Sprout aria-hidden="true" className="size-5" />
      </Link>
      <Breadcrumb className="hidden md:block" />
      <button
        type="button"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={onOpenPalette}
        className="flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-raised px-3 text-left text-sm text-ink-3 hover:border-control-line max-md:h-target md:flex-none"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{t("search.placeholder")}</span>
        <span aria-hidden="true" className="hidden shrink-0 gap-1 sm:flex">
          <Kbd>{"⌘"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <div className="flex shrink-0 items-center justify-end gap-1">
        <span className="hidden md:contents">
          <IconButton label={t("search.open")} onClick={onOpenPalette}>
            <CommandIcon aria-hidden="true" className="size-4" />
          </IconButton>
          <IconButton label={t("shortcuts.help")} onClick={onOpenShortcuts}>
            <Keyboard aria-hidden="true" className="size-4" />
          </IconButton>
        </span>
        <LanguageSwitch />
      </div>
    </header>
  );
}
