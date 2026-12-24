'use client';

import { useEffect, useId, useRef } from 'react';

import { useMotion } from './use-motion';

/*
 * Light beams from the top right, behind a whole page. motion.css drifts them on Full. Hidden from screen readers and left
 * out for higher contrast, forced colours and print (index.css).
 */

/** How much of the beam colour lies over the page where a beam is brightest. */
const BEAM_COLOUR = '#e6d2c2';
const BEAM_PEAK = 0.037;

/** Each beam: where its top edge starts and how wide it is (drawing units, left to right), and its share of the peak. */
const BEAMS = [
  { x: 1003, w: 48, strength: 1 },
  { x: 1078, w: 88, strength: 0.8 },
  { x: 1208, w: 40, strength: 1 },
  { x: 1283, w: 104, strength: 0.6 },
];

/** How far a beam leans: it starts above the top edge and ends this far to the left and this far down. */
const LEAN = 620;
const DROP = 500;

function BeamsArt() {
  const ref = useRef<SVGSVGElement>(null);
  const motion = useMotion();
  // The page's copy and the top bar's start at different moments; on one clock they stay one picture.
  useEffect(() => {
    // Not every browser has it.
    if (ref.current === null || !('getAnimations' in ref.current)) return;
    for (const animation of ref.current.getAnimations()) animation.startTime = 0;
  }, [motion]);
  const id = `beam${useId().replaceAll(/[^\w-]/gu, '')}`;
  return (
    // A fixed-size drawing hung from the top right corner, so the page's copy and the top bar's copy line up exactly.

    <svg ref={ref} className="beams ambient absolute top-0 right-0" viewBox="390 0 1050 500" focusable="false">
      {BEAMS.map((b, i) => {
        // Soft edges come from a fade across the beam (no live blur): from its left edge, at a right angle, to its right edge.
        const across = (b.w * DROP * DROP) / (LEAN * LEAN + DROP * DROP);
        return (
          <g key={b.x}>
            <linearGradient
              id={`${id}-${String(i)}`}
              gradientUnits="userSpaceOnUse"
              x1={b.x}
              y1={-20}
              x2={b.x + across}
              y2={-20 + (across * LEAN) / DROP}
            >
              {(
                [
                  ['0', 0],
                  ['.3', 1],
                  ['.7', 1],
                  ['1', 0],
                ] as const
              ).map(([at, o]) => (
                <stop key={at} offset={at} stopColor={BEAM_COLOUR} stopOpacity={o * BEAM_PEAK * b.strength} />
              ))}
            </linearGradient>
            <path
              fill={`url(#${id}-${String(i)})`}
              d={[
                `M${String(b.x)} -20h${String(b.w)}`,
                `L${String(b.x + b.w - LEAN)} ${String(DROP - 20)}h-${String(b.w)}Z`,
              ].join('')}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** Behind a whole page. It stays where it is while the page scrolls. */
export function PageBeams() {
  return (
    <div data-backdrop="page" aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <BeamsArt />
    </div>
  );
}

/** The same beams again on the solid top bar, which has to hide the page text scrolling under it. */
export function BarBeams() {
  return (
    <div data-backdrop="bar" aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <BeamsArt />
    </div>
  );
}

/** Two thin curves low in the sidebar. */
export function SidebarArcs() {
  return (
    <div
      data-backdrop="arcs"
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-[120px] -z-10 h-[300px]"
    >
      <svg
        className="block h-full w-full"
        viewBox="0 0 232 300"
        preserveAspectRatio="none"
        fill="none"
        stroke="#e4ded5"
        focusable="false"
      >
        <path strokeOpacity="0.17" vectorEffect="non-scaling-stroke" d="M-6 210C40 90 120 60 240 14" />
        <path strokeOpacity="0.11" vectorEffect="non-scaling-stroke" d="M-6 240C30 110 130 84 240 34" />
      </svg>
    </div>
  );
}
