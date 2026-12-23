import { useId } from 'react'
import { LOGO_COURSE, LOGO_FULL_BOX, LOGO_LETTERS, LOGO_MARK_BOX, LOGO_TAGLINE } from '../../assets/logoPaths'

/** The silver, from the top left of the word to the bottom right. */
const SILVER = [['0', '#fffcf4'], ['.22', '#ece1db'], ['.42', '#d3cbc6'], ['.55', '#f3ece6'], ['.74', '#cdc4be'], ['1', '#b9b0ab']]

/**
 * Where one stroke passes behind another: the shaded patch, then the line its shadow fades along (x1, y1 at the crossing to
 * x2, y2) and how dark it starts. In the units of the traced letters.
 */
const FOLDS: [path: string, x1: number, y1: number, x2: number, y2: number, dark: number][] = [
  ['M297 143V300H372V143Z', 297, 240, 350, 214, 0.85],
  ['M306 340L266 420H385V340Z', 292, 368, 362, 402, 0.85],
  ['M385 200L425 297H330V190Z', 408, 238, 340, 206, 0.85],
  ['M425 297L472 412H330V330Z', 446, 350, 398, 384, 0.7],
  ['M552 232L524 299L552 398L584 324L592 300Z', 536, 268, 572, 352, 0.85],
  ['M474 314L446 380L425 297L440 240Z', 462, 342, 436, 280, 0.55],
  ['M583 324L552 398L520 290L560 260Z', 568, 360, 540, 292, 0.5],
]

/**
 * The "Course flow" logo, traced from the owner's file: same shapes and proportions, finished in silver. Give it a height
 * or a width and the other follows. `tagline` adds "plan, learn, track, achieve", which needs about 140px of width to stay
 * readable. `tone="light"` is the original dark lettering, flat, for light backgrounds.
 */
export function Logo({ className = '', tagline = false, tone = 'dark', title = 'CourseFlow' }: { className?: string; tagline?: boolean; tone?: 'dark' | 'light'; title?: string | null }) {
  // Each copy owns its gradients: a second logo pointing at the first one's would go blank when the first is hidden.
  const id = `logo${useId().replace(/[^A-Za-z0-9_-]/g, '')}`
  const silver = tone === 'dark'
  return (
    <svg viewBox={tagline ? LOGO_FULL_BOX : LOGO_MARK_BOX} className={className} {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })} focusable="false">
      {silver && (
        <defs>
          <linearGradient id={`${id}-silver`} gradientUnits="userSpaceOnUse" x1="130" y1="130" x2="640" y2="420">
            {SILVER.map(([at, colour]) => <stop key={at} offset={at} stopColor={colour} />)}
          </linearGradient>
          <linearGradient id={`${id}-red`} gradientUnits="userSpaceOnUse" x1="320" y1="125" x2="690" y2="205">
            <stop offset="0" stopColor="#c94f4f" />
            <stop offset="1" stopColor="#b34444" />
          </linearGradient>
          <linearGradient id={`${id}-glint`}>
            <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`${id}-letters`}><path clipRule="evenodd" d={LOGO_LETTERS} /></clipPath>
          {FOLDS.map(([, x1, y1, x2, y2, dark], i) => (
            <linearGradient key={i} id={`${id}-fold${i}`} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
              <stop offset="0" stopColor="#3f3733" stopOpacity={dark} />
              <stop offset="1" stopColor="#504642" stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
      )}
      <path fill={silver ? `url(#${id}-silver)` : '#1e1b1a'} fillRule="evenodd" d={LOGO_LETTERS} />
      {silver && (
        <g clipPath={`url(#${id}-letters)`}>
          {FOLDS.map(([d], i) => <path key={i} fill={`url(#${id}-fold${i})`} d={d} />)}
          {/* Light passing over the letters (motion.css); it shows only while it moves. */}
          <rect className="glint" x="0" y="60" width="150" height="440" transform-origin="0 0" fill={`url(#${id}-glint)`} />
        </g>
      )}
      <path fill={silver ? `url(#${id}-red)` : '#963333'} fillRule="evenodd" d={LOGO_COURSE} />
      {tagline && <path fill={silver ? '#a9a19a' : '#4a4542'} d={LOGO_TAGLINE} />}
    </svg>
  )
}

/** "plan. learn. track. achieve" as real text between two thin lines: drawn inside the logo it is only a few pixels tall. */
export function Tagline({ className = '' }: { className?: string }) {
  return (
    <p className={`flex items-center justify-center gap-2 text-[12px] whitespace-nowrap text-zinc-400 ${className}`}>
      <span aria-hidden className="h-px w-4 bg-zinc-700" />
      plan. learn. track. achieve
      <span aria-hidden className="h-px w-4 bg-zinc-700" />
    </p>
  )
}
