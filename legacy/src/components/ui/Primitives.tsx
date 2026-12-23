import { cloneElement, isValidElement, useId, type ReactNode, type SelectHTMLAttributes } from 'react'
import { BookOpen, Check } from 'lucide-react'
import type { SubjectId, TopicStatus } from '../../types/models'
import { CountUp } from '../motion/CountUp'
import { Glide } from '../motion/Glide'
import { subjectById } from '../../data/subjects'

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12.5px] text-zinc-500">{eyebrow}</div>}
        <h1 className="page-title text-balance">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-zinc-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

type BadgeTone = 'neutral' | 'accent' | 'green' | 'amber' | 'red' | 'blue'
const tones: Record<BadgeTone, string> = {
  neutral: 'border-zinc-700 text-zinc-300',
  accent: 'border-accent-700 bg-accent-900 text-accent-200',
  green: 'border-sprout-600/70 bg-sprout-500/15 text-sprout-300',
  amber: 'border-amber-600/70 bg-amber-500/15 text-amber-300',
  red: 'border-bad/60 bg-bad/15 text-accent-300',
  blue: 'border-lilac-400/50 bg-lilac-400/10 text-lilac-300',
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: BadgeTone; className?: string }) {
  return <span className={`inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-[12px] font-medium whitespace-nowrap ${tones[tone]} ${className}`}>{children}</span>
}

export function ProgressBar({ value, color, className = '', label }: { value: number; color?: string; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={`h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90 ${className}`}>
      <div className="bar h-full rounded-full" style={{ ['--v' as string]: `${v}%`, background: color ?? 'var(--color-accent-500)' }} />
    </div>
  )
}

export function EmptyState({ icon, title, children, action, compact, level = 2 }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean; level?: 2 | 3 }) {
  const Heading = `h${level}` as 'h2' | 'h3'
  return (
    <div className={`flex flex-col items-center rounded-xl border border-dashed border-zinc-700 text-center ${compact ? 'px-4 py-5' : 'px-6 py-10'}`}>
      <div className="mb-2.5 text-zinc-500">{icon ?? <BookOpen size={24} strokeWidth={1.5} aria-hidden />}</div>
      <Heading className="font-[family-name:var(--font-display)] text-[18px] text-zinc-100">{title}</Heading>
      {children && <div className="mt-1 max-w-md text-[13px] text-zinc-400">{children}</div>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function SubjectTag({ id }: { id?: SubjectId }) {
  const s = subjectById(id)
  if (!s) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-400">
      {s.short}
    </span>
  )
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`field h-9 py-0 pr-7 ${className}`} {...rest}>
      {children}
    </select>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="relative inline-flex max-w-full flex-wrap rounded-full border border-zinc-700 bg-second p-0.5">
      <Glide className="rounded-full bg-accent-600" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          data-on={value === o.value ? '' : undefined}
          onClick={() => onChange(o.value)}
          className={`relative h-7 rounded-full px-3 text-[12.5px] font-medium transition-[background-color,color] duration-150 ${
            value === o.value ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ value, tabs, onChange, label }: { value: T; tabs: { value: T; label: string; count?: number }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div role="tablist" aria-label={label} className="relative -mb-px flex gap-0.5 overflow-x-auto border-b border-zinc-800">
      <Glide line className="bg-accent-500" />
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          tabIndex={value === t.value ? 0 : -1}
          onKeyDown={(e) => {
            const step = { ArrowRight: 1, ArrowLeft: -1, Home: -tabs.length, End: tabs.length }[e.key]
            if (!step) return
            e.preventDefault()
            e.stopPropagation()
            const at = tabs.indexOf(t)
            const to = Math.abs(step) > 1 ? (step > 0 ? tabs.length - 1 : 0) : (at + step + tabs.length) % tabs.length
            onChange(tabs[to].value)
            ;(e.currentTarget.parentElement?.querySelectorAll('[role=tab]')[to] as HTMLElement | undefined)?.focus()
          }}
          data-on={value === t.value ? '' : undefined}
          onClick={() => onChange(t.value)}
          className={`flex h-9 shrink-0 items-center gap-1.5 border-b-2 max-md:h-11 px-3 text-[13px] font-medium transition-colors ${
            value === t.value ? 'border-transparent text-zinc-50' : 'border-transparent text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className="num rounded-full bg-zinc-800 px-1.5 text-[12px] text-zinc-400">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export const STATUS_LABEL: Record<TopicStatus, string> = { 'not-started': 'Not started', 'in-progress': 'In progress', completed: 'Completed' }

/** A topic's state as a mark: a tick when done, a dot when started, nothing before that. */
export function StatusIcon({ status, size = 16 }: { status: TopicStatus; size?: number }) {
  if (status === 'completed')
    return (
      <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-sprout-500 text-zinc-950" style={{ width: size, height: size }}>
        <Check size={size - 5} strokeWidth={3} />
      </span>
    )
  if (status === 'in-progress') return <span className="inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}><span className="h-[3px] w-3 rounded-full bg-marigold-400" /></span>
  return null
}

/** One figure. `count` lets its numbers count up the first time it is seen (the Dashboard's). */
export function Stat({ label, value, hint, count }: { label: string; value: ReactNode; hint?: ReactNode; count?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-zinc-500">{label}</div>
      <div className="num mt-0.5 break-words text-[21px] leading-tight font-semibold text-zinc-50">{count && typeof value === 'string' ? <CountUp text={value} id={label} /> : value}</div>
      {hint && <div className="mt-0.5 text-[12px] text-zinc-500">{hint}</div>}
    </div>
  )
}

/**
 * A labelled form field. When it wraps a single input, select or textarea, the label and hint are tied to it
 * (for screen readers and clicking the label), without each form having to pass ids.
 */
export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  const auto = useId()
  let id = htmlFor
  let control = children
  const single = isValidElement<{ id?: string; 'aria-describedby'?: string }>(children) && (children.type === 'input' || children.type === 'select' || children.type === 'textarea' || children.type === Select)
  if (single) {
    id = htmlFor ?? children.props.id ?? auto
    control = cloneElement(children, { id, 'aria-describedby': children.props['aria-describedby'] ?? (hint ? `${id}-hint` : undefined) })
  }
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {control}
      {hint && <p id={id ? `${id}-hint` : undefined} className="hint mt-1">{hint}</p>}
    </div>
  )
}

export function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-700 border-t-accent-400" aria-label="Loading" />
}

/** A panel: a header row with a title (and optional action), then its body. */
export function SectionCard({ title, action, children, className = '', bodyClass = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`card ${className}`}>
      <div className="flex min-h-12 items-center justify-between gap-3 px-4 pt-3 sm:px-5 sm:pt-4">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      <div className={`px-4 pt-3 pb-4 sm:px-5 sm:pb-5 ${bodyClass}`}>{children}</div>
    </section>
  )
}
