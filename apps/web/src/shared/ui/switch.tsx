'use client';

import { Switch as Radix } from 'radix-ui';

interface SwitchProps {
  /** Its accessible name. */
  readonly label: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  onChange(isOn: boolean): void;
}

/** On or off, at once. The old app has no switch, so this is made of its colours. */
export function Switch({ label, checked, disabled = false, onChange }: Readonly<SwitchProps>) {
  return (
    <Radix.Root
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      className="group inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
    >
      <span className="flex h-5 w-9 items-center rounded-full border border-zinc-600 bg-second px-0.5 transition-colors group-data-[state=checked]:border-sprout-400 group-data-[state=checked]:bg-sprout-500 forced-colors:group-data-[state=checked]:bg-[Highlight]">
        <Radix.Thumb className="block h-3.5 w-3.5 rounded-full bg-zinc-400 transition-transform data-[state=checked]:translate-x-4 data-[state=checked]:bg-zinc-950 forced-colors:bg-[CanvasText] forced-colors:data-[state=checked]:bg-[HighlightText]" />
      </span>
    </Radix.Root>
  );
}
