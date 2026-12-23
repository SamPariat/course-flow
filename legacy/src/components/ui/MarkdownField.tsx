import { useId, useState } from 'react'
import { Markdown } from './Markdown'

/** Textarea for Markdown (with $maths$) and a preview tab. */
export function MarkdownField({
  label,
  value,
  onChange,
  rows = 5,
  placeholder,
  required,
  hint = 'Markdown supported. Write maths between $…$ or $$…$$ (LaTeX).',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  rows?: number
  placeholder?: string
  required?: boolean
  hint?: string
}) {
  const id = useId()
  const [preview, setPreview] = useState(false)
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="label mb-0">
          {label}
          {required && <span className="text-red-600"> *</span>}
        </label>
        <div className="flex rounded-md bg-zinc-100 p-0.5 text-[12px] dark:bg-zinc-800" role="tablist" aria-label={`${label} view`}>
          {(['Write', 'Preview'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={(t === 'Preview') === preview}
              onClick={() => setPreview(t === 'Preview')}
              className={`rounded px-2 py-0.5 font-medium ${(t === 'Preview') === preview ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-zinc-100' : 'text-zinc-500'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {preview ? (
        <div className="min-h-24 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800">
          {value.trim() ? <Markdown text={value} /> : <p className="text-sm text-zinc-400">Nothing to preview.</p>}
        </div>
      ) : (
        <textarea id={id} className="field font-mono text-[14px] leading-relaxed" rows={rows} value={value} placeholder={placeholder} required={required} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <p className="hint mt-1">{hint}</p>}
    </div>
  )
}
