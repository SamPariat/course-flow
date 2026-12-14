import type { JSX } from "react";

/** Number of leaflet pairs along the fern's stem. */
const LEAFLETS = 26;

/**
 * Builds the SVG path of one fern leaflet pair at a height along the stem.
 *
 * @param index - Which pair, counted from the bottom.
 * @returns The path data.
 */
function leafletPath(index: number): string {
  const y = 590 - index * 21;
  const length = 70 - index * 2;
  const rise = 26;
  const side = (sign: 1 | -1): string => {
    const x = 80 + sign * length;
    return `M80 ${String(y)} Q${String(80 + sign * length * 0.55)} ${String(y - rise * 0.2)} ${String(x)} ${String(y - rise)} Q${String(80 + sign * length * 0.5)} ${String(y + 2)} 80 ${String(y)}Z`;
  };
  return `${side(1)} ${side(-1)}`;
}

const FERN_PATH: string = [
  "M78 600 C 76 420 84 220 80 24 L 83 24 C 87 220 79 420 82 600 Z",
  ...Array.from({ length: LEAFLETS }, (_unused: unknown, index: number): string =>
    leafletPath(index),
  ),
].join(" ");

/**
 * Decorative background: faint drifting dots and a dim fern in the lower right. It is hidden
 * from assistive technology and stands still under `prefers-reduced-motion`.
 *
 * @returns The decoration.
 */
export function Backdrop(): JSX.Element {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="absolute inset-0 animate-drift bg-[radial-gradient(circle,var(--color-ink-3)_1px,transparent_1.6px)] bg-size-[56px_56px] opacity-[0.09]" />
      <svg
        viewBox="0 0 160 600"
        className="absolute -right-8 bottom-0 h-[78vh] text-good opacity-[0.07] md:right-6"
        focusable="false"
      >
        <path d={FERN_PATH} fill="currentColor" />
      </svg>
    </div>
  );
}
