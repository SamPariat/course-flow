import { Tabs as RadixTabs } from "radix-ui";
import type { ComponentPropsWithRef, JSX } from "react";

import { cx, tw } from "./cx";

/**
 * Tabs root: owns the selected value and keyboard behaviour (arrow keys, Home, End).
 *
 * @param props - Radix tabs root props.
 * @returns The rendered tabs root.
 */
export function Tabs(props: ComponentPropsWithRef<typeof RadixTabs.Root>): JSX.Element {
  return <RadixTabs.Root {...props} />;
}

/**
 * The row of tab buttons.
 *
 * @param props - Radix tabs list props.
 * @returns The rendered tab list.
 */
export function TabsList(props: ComponentPropsWithRef<typeof RadixTabs.List>): JSX.Element {
  const { className, ...rest } = props;
  return (
    <RadixTabs.List
      className={cx("flex gap-1 overflow-x-auto border-b border-line-strong", className)}
      {...rest}
    />
  );
}

const TRIGGER: string = tw(
  "-mb-px inline-flex min-h-9 cursor-pointer items-center gap-2 border-b-2 border-transparent bg-transparent px-3 text-sm font-medium whitespace-nowrap text-ink-2 hover:text-ink data-[state=active]:border-accent-500 data-[state=active]:text-ink max-md:min-h-target",
);

/**
 * One tab button.
 *
 * @param props - Radix tabs trigger props.
 * @returns The rendered tab.
 */
export function TabsTrigger(props: ComponentPropsWithRef<typeof RadixTabs.Trigger>): JSX.Element {
  const { className, ...rest } = props;
  return <RadixTabs.Trigger className={cx(TRIGGER, className)} {...rest} />;
}

/**
 * The panel shown for one tab.
 *
 * @param props - Radix tabs content props.
 * @returns The rendered tab panel.
 */
export function TabsContent(props: ComponentPropsWithRef<typeof RadixTabs.Content>): JSX.Element {
  const { className, ...rest } = props;
  return <RadixTabs.Content className={cx("pt-4", className)} {...rest} />;
}
