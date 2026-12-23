import { useEffect, useId, useRef, useState } from 'react'
import { Ellipsis } from 'lucide-react'

export interface RowMenuItem { label: string; onSelect: () => void; disabled?: boolean; danger?: boolean }

/** The less used actions of one card, behind one button. Escape or a click elsewhere closes it. */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [open])
  return (
    <div ref={box} className="relative shrink-0">
      <button ref={button} type="button" aria-label={label} title={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((v) => !v)} className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100 max-sm:h-11 max-sm:w-11">
        <Ellipsis size={18} aria-hidden />
      </button>
      {open && (
        <div id={id} className="absolute top-full right-0 z-20 mt-1 w-40 rounded-lg border border-zinc-700 bg-raised p-1 shadow-2xl">
          {items.map((x) => (
            <button key={x.label} type="button" disabled={x.disabled} onClick={() => { setOpen(false); x.onSelect() }} className={`flex min-h-9 w-full items-center rounded-md px-2.5 text-left text-[13px] hover:bg-white/[0.06] disabled:opacity-40 max-sm:min-h-11 ${x.danger ? 'text-bad' : 'text-zinc-200'}`}>{x.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
