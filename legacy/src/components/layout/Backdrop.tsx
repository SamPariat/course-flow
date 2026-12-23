import { useEffect, useId, useRef } from 'react'
import { useMotion } from '../../lib/motion'
import { BEAM_COLOUR, BEAM_PEAK, BEAMS } from './backdropArt'

/*
 * The pattern behind the pages: light beams from the top right, two curves in the sidebar, red waves on the welcome and
 * sign-in pages. All of it is drawn here (motion.css moves it, with animations on Full), hidden from screen readers and out of reach of the pointer. It is left out
 * for higher contrast, forced colours and print (index.css), and in focus mode (AppLayout).
 */

/** How far a beam leans: it starts above the top edge and ends this far to the left and this far down. */
const LEAN = 620
const DROP = 500

function BeamsArt() {
  const ref = useRef<SVGSVGElement>(null)
  const motion = useMotion()
  // The page's copy and the top bar's start at different moments; on one clock they stay one picture.
  useEffect(() => { ref.current?.getAnimations?.().forEach((a) => { a.startTime = 0 }) }, [motion])
  const id = `beam${useId().replace(/[^A-Za-z0-9_-]/g, '')}`
  return (
    // A fixed-size drawing hung from the top right corner, so the page's copy and the top bar's copy line up exactly.
    <svg ref={ref} className="beams ambient absolute top-0 right-0" viewBox="390 0 1050 500" focusable="false">
      {BEAMS.map((b, i) => {
        // Soft edges come from a fade across the beam (no live blur): from its left edge, at a right angle, to its right edge.
        const across = (b.w * DROP * DROP) / (LEAN * LEAN + DROP * DROP)
        return (
          <g key={b.x}>
            <linearGradient id={`${id}-${i}`} gradientUnits="userSpaceOnUse" x1={b.x} y1={-20} x2={b.x + across} y2={-20 + (across * LEAN) / DROP}>
              {[['0', 0], ['.3', 1], ['.7', 1], ['1', 0]].map(([at, o]) => (
                <stop key={at} offset={at} stopColor={BEAM_COLOUR} stopOpacity={+o * BEAM_PEAK * b.strength} />
              ))}
            </linearGradient>
            <path fill={`url(#${id}-${i})`} d={`M${b.x} -20h${b.w}L${b.x + b.w - LEAN} ${DROP - 20}h-${b.w}Z`} />
          </g>
        )
      })}
    </svg>
  )
}

/** Behind a whole page. It stays where it is while the page scrolls. */
export function PageBeams() {
  return (
    <div data-backdrop="page" aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <BeamsArt />
    </div>
  )
}

/** The same beams again on the solid top bar, which has to hide the page text scrolling under it. */
export function BarBeams() {
  return (
    <div data-backdrop="bar" aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <BeamsArt />
    </div>
  )
}

/** Two thin curves low in the sidebar. */
export function SidebarArcs() {
  return (
    <div data-backdrop="arcs" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[120px] -z-10 h-[300px]">
      <svg className="block h-full w-full" viewBox="0 0 232 300" preserveAspectRatio="none" fill="none" stroke="#e4ded5" focusable="false">
        <path strokeOpacity="0.17" vectorEffect="non-scaling-stroke" d="M-6 210C40 90 120 60 240 14" />
        <path strokeOpacity="0.11" vectorEffect="non-scaling-stroke" d="M-6 240C30 110 130 84 240 34" />
      </svg>
    </div>
  )
}

/** One period of the thin line that runs through the waves, twice over, so it can move on by half its width without a seam. */
const STREAM = (y: number, a: number) => `M0 ${y}C209 ${y - a} 209 ${y - a} 418 ${y}S627 ${y + a} 836 ${y}S1045 ${y - a} 1254 ${y}S1463 ${y + a} 1672 ${y}`

/** Red hills with a thin bright edge and two lines flowing through them, across the full width of wherever they are put. */
export function Waves({ className = '', place }: { className?: string; place: 'cards' | 'foot' }) {
  const id = `wave${useId().replace(/[^A-Za-z0-9_-]/g, '')}`
  const edge = (opacity: number, d: string) => <path fill="none" stroke="#b34444" strokeOpacity={opacity} vectorEffect="non-scaling-stroke" d={d} />
  // Each hill is its own layer, so the browser can move it without drawing it again.
  const layer = 'absolute inset-0 block h-full w-full'
  const art = { viewBox: '0 0 1672 180', preserveAspectRatio: 'none', focusable: 'false' } as const
  const fade = (name: string, x1: string, x2: string, from: string, to: string) => (
    <linearGradient id={`${id}-${name}`} x1={x1} x2={x2}><stop offset="0" stopColor="#7a2a2a" stopOpacity={from} /><stop offset="1" stopColor="#7a2a2a" stopOpacity={to} /></linearGradient>
  )
  const line = (cls: string, y: number, a: number, opacity: number) => (
    <svg {...art} className={`wave-line ambient absolute inset-y-0 left-0 block h-full w-[200%] ${cls}`}>
      {edge(opacity, STREAM(y, a))}
    </svg>
  )
  return (
    <div data-waves={place} aria-hidden="true" className={`waves pointer-events-none overflow-hidden ${/\babsolute\b/.test(className) ? '' : 'relative'} ${className}`}>
      {line('back', 128, 46, 0.16)}
      <svg {...art} className={`${layer} wave-b ambient origin-bottom-left`}>
        {fade('b', '0', '1', '0.31', '0.03')}
        <path fill={`url(#${id}-b)`} d="M80 104C300 60 480 110 680 180H345C240 150 160 110 80 104Z" />
        {edge(0.35, 'M80 104C300 60 480 110 680 180')}
      </svg>
      <svg {...art} className={`${layer} wave-a ambient origin-bottom-left`}>
        {fade('a', '0', '1', '0.62', '0.05')}
        <path fill={`url(#${id}-a)`} d="M0 98C140 92 230 150 345 180H0Z" />
        {edge(0.6, 'M0 98C140 92 230 150 345 180')}
      </svg>
      <svg {...art} className={`${layer} wave-c ambient origin-bottom-right`}>
        {fade('c', '1', '0', '0.5', '0.04')}
        <path fill={`url(#${id}-c)`} d="M1672 62C1500 30 1330 130 1150 180H1672Z" />
        {edge(0.6, 'M1672 82C1560 90 1440 150 1360 180')}
        {edge(0.45, 'M1672 72C1500 30 1330 130 1150 180')}
      </svg>
      {line('', 150, 30, 0.26)}
    </div>
  )
}
