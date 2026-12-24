'use client';

import { Checkbox as Radix } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

interface CheckboxProps extends Omit<ComponentProps<typeof Radix.Root>, 'checked' | 'children' | 'onChange'> {
  readonly checked: boolean;
  onChange(isChecked: boolean): void;
  /** The words beside the box. Without them, give `aria-label`. */
  readonly label?: ReactNode;
}

/* The tick box index.css draws for the browser's own, drawn the same on Radix's button. */
const BOX =
  'relative size-4 min-h-0 min-w-0 shrink-0 cursor-pointer rounded-[5px] border-[1.5px] border-zinc-600 bg-second p-0 align-middle ' +
  'transition-[background-color,border-color] duration-[180ms] max-md:min-h-0 max-md:min-w-0 enabled:hover:border-sprout-400 ' +
  'data-[state=checked]:border-sprout-400 data-[state=checked]:bg-sprout-400 disabled:cursor-not-allowed disabled:opacity-45 ' +
  "before:absolute before:inset-[17%] before:bg-[#090707] before:opacity-0 before:transition-opacity before:duration-150 before:content-[''] " +
  'before:[clip-path:polygon(14%_52%,0_66%,38%_100%,100%_26%,86%_12%,38%_72%)] data-[state=checked]:before:opacity-100 ' +
  'forced-colors:data-[state=checked]:before:bg-[CanvasText]';

/** A tick box. */
export function Checkbox({ label, checked, onChange, className = '', ...rest }: Readonly<CheckboxProps>) {
  const box = (
    <Radix.Root
      checked={checked}
      onCheckedChange={(next) => {
        onChange(next === true);
      }}
      className={`${BOX} ${className}`}
      {...rest}
    />
  );
  if (label === undefined) return box;
  return (
    <label className="flex min-h-7 items-center gap-2 text-[13px] text-zinc-300 max-md:min-h-11">
      {box}
      {label}
    </label>
  );
}
