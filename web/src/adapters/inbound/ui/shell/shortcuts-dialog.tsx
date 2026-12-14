import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Dialog } from "../design-system/dialog";
import { Kbd } from "../design-system/kbd";
import type { INavItem } from "../navigation/nav-items";

/** Props for `ShortcutsDialog`. */
export interface IShortcutsDialogProps {
  /** Whether it is open. */
  readonly open: boolean;
  /** Called when it should open or close. */
  readonly onOpenChange: (open: boolean) => void;
  /** Screens that have a G shortcut. */
  readonly destinations: readonly INavItem[];
}

/**
 * Lists the keyboard shortcuts: Ctrl/⌘ K, ?, and G then a letter for each screen.
 *
 * @param props - Open state and the screens.
 * @returns The dialog.
 */
export function ShortcutsDialog(props: IShortcutsDialogProps): JSX.Element {
  const { open, onOpenChange, destinations } = props;
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("shortcuts.title")}
      description={t("shortcuts.description")}
      closeLabel={t("shortcuts.close")}
    >
      <dl className="m-0 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 text-sm">
        <dt className="text-ink">{t("shortcuts.openPalette")}</dt>
        <dd className="m-0 flex gap-1">
          <Kbd>{"⌘"}</Kbd>
          <Kbd>K</Kbd>
        </dd>
        <dt className="text-ink">{t("shortcuts.showHelp")}</dt>
        <dd className="m-0 flex gap-1">
          <Kbd>?</Kbd>
        </dd>
        {destinations.map((item: INavItem): JSX.Element => (
          <div key={item.to} className="col-span-2 grid grid-cols-subgrid items-center">
            <dt className="text-ink-2">{t(item.labelKey)}</dt>
            <dd className="m-0 flex items-center gap-1">
              <Kbd>G</Kbd>
              <span className="text-xs text-ink-3">{t("shortcuts.then")}</span>
              <Kbd>{item.shortcut.toUpperCase()}</Kbd>
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
