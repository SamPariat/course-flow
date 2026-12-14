import { Slot } from "radix-ui";
import type { ComponentPropsWithRef, JSX } from "react";

import { cx, tw } from "./cx";

/** Visual weight of a button. */
export type TButtonVariant = "primary" | "secondary" | "ghost";

/** Props for `Button`. */
export interface IButtonProps extends ComponentPropsWithRef<"button"> {
  /** Visual weight; secondary by default. */
  readonly variant?: TButtonVariant;
  /** Render the child element (a link, say) with button styling instead of a `<button>`. */
  readonly asChild?: boolean;
}

const BASE: string = tw(
  "inline-flex min-h-8 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent px-3.5 text-center text-sm leading-tight font-medium no-underline transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-md:min-h-target",
);

const VARIANTS: Record<TButtonVariant, string> = {
  primary: tw("bg-accent-600 text-on-accent hover:bg-accent-500"),
  secondary: tw("border-control-line bg-raised text-ink hover:border-ink-2"),
  ghost: tw("bg-transparent text-ink-2 hover:bg-raised hover:text-ink"),
};

/**
 * Button in three weights: primary (accent), secondary (outlined) and ghost.
 *
 * @param props - Button props.
 * @returns The rendered button.
 */
export function Button(props: IButtonProps): JSX.Element {
  const { variant = "secondary", asChild = false, className, type = "button", ...rest } = props;
  const classes = cx(BASE, VARIANTS[variant], className);
  if (asChild) {
    return <Slot.Root className={classes} {...rest} />;
  }
  return <button type={type} className={classes} {...rest} />;
}
