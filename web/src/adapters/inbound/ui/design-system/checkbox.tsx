import { Check } from "lucide-react";
import { Checkbox as RadixCheckbox } from "radix-ui";
import { type JSX, useId } from "react";

/** Props for `Checkbox`. */
export interface ICheckboxProps {
  /** Visible, already translated label. */
  readonly label: string;
  /** Whether it is ticked. */
  readonly checked: boolean;
  /** Called with the new state. */
  readonly onCheckedChange: (checked: boolean) => void;
  /** Disables the checkbox. */
  readonly disabled?: boolean;
}

/**
 * Labelled checkbox. The whole label is a 44 px tall touch target.
 *
 * @param props - Label, state and change handler.
 * @returns The rendered checkbox with its label.
 */
export function Checkbox(props: ICheckboxProps): JSX.Element {
  const { label, checked, onCheckedChange, disabled = false } = props;
  const id = useId();
  return (
    <div className="inline-flex min-h-8 items-center gap-2 max-md:min-h-target">
      <RadixCheckbox.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next: boolean | "indeterminate"): void => {
          onCheckedChange(next === true);
        }}
        className="grid size-[18px] shrink-0 cursor-pointer place-items-center rounded-xs border border-control-line bg-raised text-on-accent data-[state=checked]:border-accent-500 data-[state=checked]:bg-accent-600"
      >
        <RadixCheckbox.Indicator>
          <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
        </RadixCheckbox.Indicator>
      </RadixCheckbox.Root>
      <label htmlFor={id} className="cursor-pointer text-sm text-ink">
        {label}
      </label>
    </div>
  );
}
