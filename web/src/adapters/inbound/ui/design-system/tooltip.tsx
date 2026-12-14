import { Tooltip as RadixTooltip } from "radix-ui";
import type { JSX, ReactNode } from "react";

/** Props for `Tooltip`. */
export interface ITooltipProps {
  /** Text shown in the tooltip. */
  readonly content: ReactNode;
  /** The single element that triggers it; it must accept a ref. */
  readonly children: ReactNode;
}

/**
 * Tooltip shown on hover and keyboard focus. It brings its own provider so it works anywhere.
 *
 * @param props - Tooltip props.
 * @returns The trigger wrapped with a tooltip.
 */
export function Tooltip(props: ITooltipProps): JSX.Element {
  const { content, children } = props;
  return (
    <RadixTooltip.Provider delayDuration={300}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            className="z-50 max-w-65 animate-fade-in rounded-md border border-line-strong bg-raised px-2.5 py-1.5 text-xs text-ink"
            sideOffset={6}
          >
            {content}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
