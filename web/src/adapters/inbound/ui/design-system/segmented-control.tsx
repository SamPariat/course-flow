import { RadioGroup } from "radix-ui";
import type { JSX } from "react";

import { tw } from "./cx";

/** One choice in a `SegmentedControl`. */
export interface ISegmentedOption {
  /** Value reported when this choice is selected. */
  readonly value: string;
  /** Visible, already translated label. */
  readonly label: string;
  /** Longer accessible name when the visible label is short, such as "EN". */
  readonly ariaLabel?: string;
}

/** Props for `SegmentedControl`. */
export interface ISegmentedControlProps {
  /** Accessible name of the group (already translated). */
  readonly label: string;
  /** The choices, in order. */
  readonly options: readonly ISegmentedOption[];
  /** The selected value. */
  readonly value: string;
  /** Called with the new value. */
  readonly onValueChange: (value: string) => void;
}

const ITEM: string = tw(
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent px-3 text-sm font-medium whitespace-nowrap text-ink-2 hover:text-ink data-[state=checked]:bg-accent-600 data-[state=checked]:text-on-accent max-md:min-h-9",
);

/**
 * Pill-shaped single choice, such as "By unit / In order" or English / Hindi.
 *
 * @param props - Group name, options and the selected value.
 * @returns The rendered control.
 */
export function SegmentedControl(props: ISegmentedControlProps): JSX.Element {
  const { label, options, value, onValueChange } = props;
  return (
    <RadioGroup.Root
      aria-label={label}
      orientation="horizontal"
      value={value}
      onValueChange={onValueChange}
      className="rounded-3xl inline-flex max-w-full flex-wrap gap-0.5 border border-control-line bg-raised p-0.5 max-md:min-h-target max-md:items-center"
    >
      {options.map((option: ISegmentedOption): JSX.Element => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          aria-label={option.ariaLabel}
          className={ITEM}
        >
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
