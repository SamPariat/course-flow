import type { ComponentPropsWithRef, JSX } from "react";

import { cx, tw } from "./cx";
import { Tooltip } from "./tooltip";

/** Props for `IconButton`. */
export interface IIconButtonProps extends Omit<ComponentPropsWithRef<"button">, "aria-label"> {
  /** What the button does; it is the accessible name and the tooltip text. */
  readonly label: string;
}

const CLASSES: string = tw(
  "inline-grid size-9 cursor-pointer place-items-center rounded-md border border-transparent bg-transparent p-0 text-ink-2 transition-colors duration-150 hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-line-strong aria-pressed:bg-raised aria-pressed:text-ink max-md:size-target",
);

/**
 * Square icon-only button. The label is required because an icon alone is not a name.
 *
 * @param props - Button props plus the required label.
 * @returns The rendered button with a tooltip.
 */
export function IconButton(props: IIconButtonProps): JSX.Element {
  const { label, className, type = "button", children, ...rest } = props;
  return (
    <Tooltip content={label}>
      <button type={type} aria-label={label} className={cx(CLASSES, className)} {...rest}>
        {children}
      </button>
    </Tooltip>
  );
}
