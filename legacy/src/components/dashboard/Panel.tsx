import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import type { SolidName } from '../ui/SolidIcons'

/** One dashboard card: a heading, an optional action on the right, then the content. `fold` closes it on a phone until its heading is pressed. */
export function Panel({ id, title, action, fold, children, className = '' }: { id: string; title: string; icon?: SolidName; action?: ReactNode; fold?: boolean; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  const shut = fold && !open
  return (
    <section aria-labelledby={id} className={`card card-pad flex min-w-0 flex-col ${className}`}>
      <div className={`flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1 ${shut ? 'sm:mb-3' : 'mb-3'}`}>
        <h2 id={id} className="section-title max-sm:flex-1">
          {fold && (
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-9 w-full items-center justify-between gap-2 text-left sm:hidden">
              {title}<ChevronDown size={18} aria-hidden className={`text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
          <span className={fold ? 'max-sm:hidden' : ''}>{title}</span>
        </h2>
        {action && <div className={shut ? 'max-sm:hidden' : ''}>{action}</div>}
      </div>
      <div className={`flex min-w-0 flex-1 flex-col ${shut ? 'max-sm:hidden' : ''}`}>{children}</div>
    </section>
  )
}

export function PanelLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="flex min-h-7 items-center gap-1 max-md:min-h-11 text-[12.5px] text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-zinc-100 hover:decoration-zinc-400">
      {children}
    </Link>
  )
}

/** A grey shape the size of what is loading, so nothing jumps when it arrives. */
export function Skeleton({ className }: { className: string }) {
  return <span aria-hidden className={`block rounded-md bg-raised motion-safe:animate-pulse ${className}`} />
}
