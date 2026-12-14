import { Command } from "cmdk";
import { Search } from "lucide-react";
import { Dialog, VisuallyHidden } from "radix-ui";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Kbd } from "../design-system/kbd";
import type { INavItem, TTranslationKey } from "../navigation/nav-items";

/** An action the palette can run besides going to a screen. */
export interface IPaletteAction {
  /** Stable id. */
  readonly id: string;
  /** Translated label key. */
  readonly labelKey: TTranslationKey;
  /** Runs it. */
  readonly run: () => void;
}

/** Props for `CommandPalette`. */
export interface ICommandPaletteProps {
  /** Whether it is open. */
  readonly open: boolean;
  /** Called when it should open or close. */
  readonly onOpenChange: (open: boolean) => void;
  /** Screens to go to. */
  readonly destinations: readonly INavItem[];
  /** Called with the screen the student picked. */
  readonly onGo: (item: INavItem) => void;
  /** Other actions. */
  readonly actions: readonly IPaletteAction[];
}

const ITEM =
  "flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 text-sm text-ink data-[selected=true]:bg-accent-900 max-md:min-h-target";

/**
 * Command palette: type to filter, arrow keys to move, Enter to run. Opened with Ctrl+K or ⌘K.
 *
 * @param props - Open state, the screens and the actions.
 * @returns The palette dialog.
 */
export function CommandPalette(props: ICommandPaletteProps): JSX.Element {
  const { open, onOpenChange, destinations, onGo, actions } = props;
  const { t } = useTranslation();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-black/60 fixed inset-0 z-40 animate-fade-in" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[10vh] left-1/2 z-50 w-[min(36rem,calc(100vw-1.5rem))] -translate-x-1/2 animate-fade-in overflow-hidden rounded-xl border border-line-strong bg-panel"
        >
          <VisuallyHidden.Root asChild>
            <Dialog.Title>{t("search.title")}</Dialog.Title>
          </VisuallyHidden.Root>
          <Command label={t("search.title")} loop>
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search aria-hidden="true" className="size-4 shrink-0 text-ink-3" />
              <Command.Input
                placeholder={t("search.placeholder")}
                className="min-h-11 w-full border-0 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
              />
            </div>
            <Command.List className="max-h-80 overflow-y-auto p-2">
              <Command.Empty className="px-2 py-6 text-center text-sm text-ink-2">
                {t("search.empty")}
              </Command.Empty>
              <Command.Group
                heading={t("search.goTo")}
                className="**:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-ink-3"
              >
                {destinations.map((item: INavItem): JSX.Element => (
                  <Command.Item
                    key={item.to}
                    value={t(item.labelKey)}
                    onSelect={(): void => {
                      onGo(item);
                    }}
                    className={ITEM}
                  >
                    <item.icon aria-hidden="true" className="size-4 shrink-0 text-ink-2" />
                    <span className="min-w-0 flex-1">{t(item.labelKey)}</span>
                    <span aria-hidden="true" className="flex gap-1">
                      <Kbd>G</Kbd>
                      <Kbd>{item.shortcut.toUpperCase()}</Kbd>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group
                heading={t("search.actions")}
                className="**:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-ink-3"
              >
                {actions.map((action: IPaletteAction): JSX.Element => (
                  <Command.Item
                    key={action.id}
                    value={t(action.labelKey)}
                    onSelect={action.run}
                    className={ITEM}
                  >
                    {t(action.labelKey)}
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
