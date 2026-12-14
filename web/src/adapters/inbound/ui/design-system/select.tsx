import { Check, ChevronDown } from "lucide-react";
import { Select as RadixSelect } from "radix-ui";
import type { JSX } from "react";

/** One choice in a `Select`. */
export interface ISelectOption {
  /** Value reported when chosen. It must not be an empty string. */
  readonly value: string;
  /** Visible, already translated label. */
  readonly label: string;
}

/** Props for `Select`. */
export interface ISelectProps {
  /** Accessible name (already translated). */
  readonly label: string;
  /** The choices, in order. */
  readonly options: readonly ISelectOption[];
  /** The selected value. */
  readonly value: string;
  /** Called with the new value. */
  readonly onValueChange: (value: string) => void;
}

/**
 * Drop-down choice with type-ahead and full keyboard support.
 *
 * @param props - Select props.
 * @returns The rendered select.
 */
export function Select(props: ISelectProps): JSX.Element {
  const { label, options, value, onValueChange } = props;
  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange}>
      <RadixSelect.Trigger
        aria-label={label}
        className="inline-flex min-h-9 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-control-line bg-raised px-3 text-sm text-ink max-md:min-h-target"
      >
        <RadixSelect.Value />
        <RadixSelect.Icon>
          <ChevronDown aria-hidden="true" className="size-4 text-ink-2" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          className="z-50 min-w-(--radix-select-trigger-width) animate-fade-in rounded-lg border border-line-strong bg-raised p-1"
        >
          <RadixSelect.Viewport>
            {options.map((option: ISelectOption): JSX.Element => (
              <RadixSelect.Item
                key={option.value}
                value={option.value}
                className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-ink outline-none data-[highlighted]:bg-accent-900 max-md:min-h-target"
              >
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className="ml-auto">
                  <Check aria-hidden="true" className="size-4" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
