import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'
type Size = 'sm' | 'md'

const base =
  'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none ' +
  'transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] ' +
  'disabled:pointer-events-none disabled:opacity-50 md:min-h-7 max-md:min-h-11'
// main buttons are fully rounded; the small ones that sit in rows and tables keep square corners
const sizes: Record<Size, string> = {
  sm: 'h-7 rounded-md px-2.5 text-[12.5px]',
  md: 'h-9 rounded-full px-4 text-[13px]',
}
const variants: Record<Variant, string> = {
  primary: 'border border-selected-line bg-accent-600 font-semibold text-zinc-100 hover:border-accent-700 hover:bg-accent-700',
  secondary: 'border border-zinc-700 bg-raised text-zinc-100 hover:border-zinc-500 hover:bg-zinc-800',
  ghost: 'text-zinc-300 hover:bg-white/[0.06] hover:text-zinc-100',
  subtle: 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700',
  // deleting is outlined, so it never looks like the main burgundy button
  danger: 'border border-bad/70 text-accent-300 hover:bg-bad/15 hover:text-zinc-50',
}

export function buttonClass(variant: Variant = 'secondary', size: Size = 'md', extra = ''): string {
  return `${base} ${sizes[size]} ${variants[variant]} ${extra}`
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, className = '', children, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </button>
  )
})

export function ButtonLink({ variant = 'secondary', size = 'md', icon, className = '', children, ...rest }: LinkProps & { variant?: Variant; size?: Size; icon?: ReactNode }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  )
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  active?: boolean
  size?: 'sm' | 'md'
}

/** Square button with an icon; `label` becomes the accessible name and tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, active, size = 'md', className = '', children, type = 'button', ...rest },
  ref,
) {
  const dim = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9'
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-md transition-[background-color,color,transform] active:scale-90 disabled:opacity-40 ${
        active ? 'bg-accent-900 text-accent-200' : 'text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
})
