import { Progress as RadixProgress } from "radix-ui";
import type { JSX } from "react";

/** Props for `Progress`. */
export interface IProgressProps {
  /** Current amount, from 0 to `max`. */
  readonly value: number;
  /** Amount that counts as finished; 100 by default. */
  readonly max?: number;
  /** Translated accessible name, for example "Course progress". */
  readonly label: string;
}

/**
 * Thin progress bar in the accent colour.
 *
 * @param props - Progress props.
 * @returns The rendered progress bar.
 */
export function Progress(props: IProgressProps): JSX.Element {
  const { value, max = 100, label } = props;
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <RadixProgress.Root
      aria-label={label}
      value={value}
      max={max}
      className="h-1.5 w-full overflow-hidden rounded-full bg-line-strong"
    >
      <RadixProgress.Indicator
        className="h-full rounded-full bg-accent-500 transition-[width] duration-300"
        style={{ width: `${String(percent)}%` }}
      />
    </RadixProgress.Root>
  );
}
