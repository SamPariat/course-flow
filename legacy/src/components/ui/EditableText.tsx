import { useEffect, useState } from 'react'

/** A text input that commits on blur or Enter and reverts on Escape (or when left empty and required). */
export function EditableText({
  value,
  onCommit,
  label,
  placeholder,
  required = true,
  className = '',
}: {
  value: string
  onCommit: (v: string) => void
  label: string
  placeholder?: string
  required?: boolean
  className?: string
}) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const commit = () => {
    const t = v.replace(/\s+/g, ' ').trim()
    if (required && !t) return setV(value)
    if (t !== value) onCommit(t)
  }
  return (
    <input
      aria-label={label}
      title={label}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setV(value)
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur())
        }
      }}
      className={`h-8 rounded-md border border-transparent bg-transparent px-2 text-sm text-zinc-900 hover:border-zinc-300 focus:border-accent-500 focus:bg-white focus:ring-2 focus:ring-accent-500/20 focus:outline-none dark:text-zinc-100 dark:hover:border-zinc-700 dark:focus:bg-zinc-900 ${className}`}
    />
  )
}
