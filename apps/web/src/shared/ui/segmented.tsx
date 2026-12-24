'use client';

import { RadioGroup as Radix } from 'radix-ui';

import { Glide } from './glide';

interface SegmentedProps<Value extends string> {
  /** Names the group. */
  readonly label: string;
  readonly value: Value;
  readonly options: readonly { readonly value: Value; readonly label: string }[];
  onChange(value: Value): void;
}

/** One of a few, side by side. Arrow keys move between them. */
export function Segmented<Value extends string>({ label, value, options, onChange }: Readonly<SegmentedProps<Value>>) {
  return (
    <Radix.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        const chosen = options.find((option) => option.value === next);
        if (chosen !== undefined) onChange(chosen.value);
      }}
      // Half as round as one row is high: a pill, and still round the pill of the chosen option when the options wrap.
      className="relative inline-flex max-w-full flex-wrap rounded-[25px] border border-zinc-700 bg-second p-0.5 md:rounded-[17px]"
    >
      <Glide className="rounded-full bg-accent-600" />
      {options.map((option) => (
        <Radix.Item
          key={option.value}
          value={option.value}
          data-on={value === option.value ? '' : undefined}
          className={`relative h-7 rounded-full px-3 text-[12.5px] font-medium transition-[background-color,color] duration-150 ${
            value === option.value ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          {option.label}
        </Radix.Item>
      ))}
    </Radix.Root>
  );
}
