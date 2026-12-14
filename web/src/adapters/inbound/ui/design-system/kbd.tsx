import type { ComponentPropsWithRef, JSX } from "react";

import { cx, tw } from "./cx";

const CLASSES: string = tw(
  "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-xs border border-line-strong bg-raised px-1 font-mono text-[0.6875rem] leading-none text-ink-3",
);

/**
 * Keyboard hint in the system monospace face.
 *
 * @param props - Props for the `<kbd>` element.
 * @returns The rendered key cap.
 */
export function Kbd(props: ComponentPropsWithRef<"kbd">): JSX.Element {
  const { className, ...rest } = props;
  return <kbd className={cx(CLASSES, className)} {...rest} />;
}
