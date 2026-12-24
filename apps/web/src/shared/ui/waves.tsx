import { useId } from 'react';

/*
 * Red waves on the welcome and sign-in pages (motion.css moves them on Full), hidden from screen readers and out of reach
 * of the pointer. Left out for higher contrast, forced colours and print (index.css).
 */

/** One period of the thin line that runs through the waves, twice over, so it can move on by half its width without a seam. */
function stream(y: number, a: number): string {
  const up = String(y - a);
  const down = String(y + a);
  const at = String(y);
  return `M0 ${at}C209 ${up} 209 ${up} 418 ${at}S627 ${down} 836 ${at}S1045 ${up} 1254 ${at}S1463 ${down} 1672 ${at}`;
}

const LINES = {
  back: { motion: 'back', d: stream(128, 46), opacity: 0.16 },
  front: { motion: '', d: stream(150, 30), opacity: 0.26 },
};

/** Each hill: its fade from one side to the other, its shape, and the thin bright edges along it. */
const HILLS = [
  {
    name: 'b',
    across: { x1: '0', x2: '1' },
    fade: ['0.31', '0.03'],
    motion: 'wave-b ambient origin-bottom-left',
    shape: 'M80 104C300 60 480 110 680 180H345C240 150 160 110 80 104Z',
    edges: [{ opacity: 0.35, d: 'M80 104C300 60 480 110 680 180' }],
  },
  {
    name: 'a',
    across: { x1: '0', x2: '1' },
    fade: ['0.62', '0.05'],
    motion: 'wave-a ambient origin-bottom-left',
    shape: 'M0 98C140 92 230 150 345 180H0Z',
    edges: [{ opacity: 0.6, d: 'M0 98C140 92 230 150 345 180' }],
  },
  {
    name: 'c',
    across: { x1: '1', x2: '0' },
    fade: ['0.5', '0.04'],
    motion: 'wave-c ambient origin-bottom-right',
    shape: 'M1672 62C1500 30 1330 130 1150 180H1672Z',
    edges: [
      { opacity: 0.6, d: 'M1672 82C1560 90 1440 150 1360 180' },
      { opacity: 0.45, d: 'M1672 72C1500 30 1330 130 1150 180' },
    ],
  },
] as const;

const ART = { viewBox: '0 0 1672 180', preserveAspectRatio: 'none', focusable: 'false' } as const;

function Edge({ d, opacity }: { readonly d: string; readonly opacity: number }) {
  return <path fill="none" stroke="#b34444" strokeOpacity={opacity} vectorEffect="non-scaling-stroke" d={d} />;
}

function Line({ motion, d, opacity }: Readonly<(typeof LINES)['back']>) {
  return (
    <svg {...ART} className={`wave-line ambient absolute inset-y-0 left-0 block h-full w-[200%] ${motion}`}>
      <Edge d={d} opacity={opacity} />
    </svg>
  );
}

interface WavesProps {
  readonly className?: string;
  readonly place: 'cards' | 'foot';
}

/** Red hills with a thin bright edge and two lines flowing through them, across the full width of where they are put. */
export function Waves({ className = '', place }: WavesProps) {
  const id = `wave${useId().replaceAll(/[^\w-]/gu, '')}`;
  return (
    <div
      data-waves={place}
      aria-hidden="true"

      className={`waves pointer-events-none overflow-hidden ${/\babsolute\b/u.test(className) ? '' : 'relative'} ${className}`}
    >
      <Line {...LINES.back} />
      {/* Each hill is its own layer, so the browser can move it without drawing it again. */}
      {HILLS.map(({ name, across, fade, motion, shape, edges }) => (
        <svg key={name} {...ART} className={`absolute inset-0 block h-full w-full ${motion}`}>
          <linearGradient id={`${id}-${name}`} {...across}>
            <stop offset="0" stopColor="#7a2a2a" stopOpacity={fade[0]} />
            <stop offset="1" stopColor="#7a2a2a" stopOpacity={fade[1]} />
          </linearGradient>
          <path fill={`url(#${id}-${name})`} d={shape} />
          {edges.map((edge) => (
            <Edge key={edge.d} {...edge} />
          ))}
        </svg>
      ))}
      <Line {...LINES.front} />
    </div>
  );
}
