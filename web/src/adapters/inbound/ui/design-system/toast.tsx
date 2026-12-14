import { X } from "lucide-react";
import { Toast as RadixToast } from "radix-ui";
import type { JSX } from "react";

/** Props for `ToastRegion`. */
export interface IToastRegionProps {
  /** Whether the toast is showing. */
  readonly open: boolean;
  /** Called when it closes (timeout, swipe or the close button). */
  readonly onOpenChange: (open: boolean) => void;
  /** Translated message. It is announced politely to screen readers. */
  readonly message: string;
  /** Translated label of the close button. */
  readonly closeLabel: string;
}

/**
 * One live-announced toast and the region that hosts it.
 *
 * @param props - Toast props.
 * @returns The rendered provider, toast and viewport.
 */
export function ToastRegion(props: IToastRegionProps): JSX.Element {
  const { open, onOpenChange, message, closeLabel } = props;
  return (
    <RadixToast.Provider duration={4000} swipeDirection="right">
      <RadixToast.Root
        open={open}
        onOpenChange={onOpenChange}
        className="flex items-center gap-3 rounded-lg border border-line-strong bg-raised py-2 pr-2 pl-4 text-sm text-ink data-[state=open]:animate-toast-in"
      >
        <RadixToast.Description className="flex-1">{message}</RadixToast.Description>
        <RadixToast.Close
          aria-label={closeLabel}
          className="inline-grid size-9 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-2 hover:text-ink max-md:size-target"
        >
          <X aria-hidden="true" className="size-4" />
        </RadixToast.Close>
      </RadixToast.Root>
      <RadixToast.Viewport className="fixed right-4 bottom-[calc(var(--spacing-statusbar)+1rem)] z-50 m-0 flex w-[min(24rem,calc(100vw-2rem))] list-none flex-col gap-2 p-0 outline-none max-md:bottom-[calc(var(--spacing-tabbar)+var(--spacing-statusbar)+1rem)]" />
    </RadixToast.Provider>
  );
}
