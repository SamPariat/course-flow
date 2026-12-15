import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import type { JSX, ReactNode } from "react";

import { cx, tw } from "./cx";
import { IconButton } from "./icon-button";

/** Where a dialog sits: centred, or as a sheet from the bottom on phones. */
export type TDialogPlacement = "center" | "bottom";

/** Props for `Dialog`. */
export interface IDialogProps {
  /** Whether the dialog is open. */
  readonly open: boolean;
  /** Called when it should open or close (Escape, overlay click, close button). */
  readonly onOpenChange: (open: boolean) => void;
  /** Visible, translated title; it is also the dialog's accessible name. */
  readonly title: string;
  /** Translated text for the close button's label. */
  readonly closeLabel: string;
  /** Optional translated description under the title. */
  readonly description?: string | undefined;
  /** `bottom` makes a sheet that hugs the bottom edge; centred by default. */
  readonly placement?: TDialogPlacement;
  /** Dialog body. */
  readonly children: ReactNode;
}

const PLACEMENTS: Record<TDialogPlacement, string> = {
  center: tw(
    "top-1/2 left-1/2 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl",
  ),
  bottom: tw(
    "inset-x-0 bottom-0 w-full rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]",
  ),
};

/**
 * Modal dialog with focus trap, Escape to close and a labelled close button.
 *
 * @param props - Dialog props.
 * @returns The rendered dialog.
 */
export function Dialog(props: IDialogProps): JSX.Element {
  const {
    open,
    onOpenChange,
    title,
    closeLabel,
    description,
    placement = "center",
    children,
  } = props;
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bg-black/60 fixed inset-0 z-40 animate-fade-in" />
        <RadixDialog.Content
          {...(description === undefined ? { "aria-describedby": undefined } : {})}
          className={cx(
            "fixed z-50 max-h-[85dvh] animate-fade-in overflow-y-auto border border-line-strong bg-panel p-5",
            PLACEMENTS[placement],
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <RadixDialog.Title className="font-serif text-lg text-ink">{title}</RadixDialog.Title>
            <RadixDialog.Close asChild>
              <IconButton label={closeLabel}>
                <X aria-hidden="true" className="size-4" />
              </IconButton>
            </RadixDialog.Close>
          </div>
          {description === undefined ? null : (
            <RadixDialog.Description className="mt-1 text-sm text-ink-2">
              {description}
            </RadixDialog.Description>
          )}
          <div className="mt-4">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
