import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { motionLevel } from '../../lib/motion'
import { X } from 'lucide-react'
import { Button, IconButton } from './Button'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}

const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }

/** What a window shows. When it closes, the last of it stays inside for the moment the window takes to glide away. */
export function useHeld(open: boolean, content: ReactNode): ReactNode {
  const [phase, setPhase] = useState<'open' | 'leaving' | 'gone'>(open ? 'open' : 'gone')
  const last = useRef<ReactNode>(null)
  if (open && phase !== 'open') setPhase('open')
  if (!open && phase === 'open') setPhase(motionLevel() === 'off' ? 'gone' : 'leaving')
  if (open) last.current = content
  useEffect(() => {
    if (phase !== 'leaving') return
    const id = setTimeout(() => setPhase('gone'), 190)
    return () => clearTimeout(id)
  }, [phase])
  return open ? content : phase === 'leaving' ? last.current : null
}

/** Native <dialog>: focus is trapped and Escape closes it without extra code. */
export function Dialog({ open, onClose, title, description, children, footer, size = 'md' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // a dialog taken off the page while open still has to hand focus back to what opened it
  // (a layout effect: its clean-up runs while the element is still attached, which focus restoring needs)
  useLayoutEffect(() => {
    const d = ref.current
    return () => { if (d?.open) d.close() }
  }, [])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      try {
        d.showModal()
      } catch {
        d.setAttribute('open', '')
      }
    } else if (!open && d.open) d.close()
  }, [open])
  const inside = useHeld(open, open && (
    <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="flex items-start gap-3 border-b border-zinc-800 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="font-[family-name:var(--font-display)] text-[20px] leading-7 text-zinc-100">{title}</h2>
          {description && <div className="mt-0.5 text-[12.5px] text-zinc-400">{description}</div>}
        </div>
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X size={15} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-800 bg-zinc-900 px-4 py-2.5">{footer}</div>}
    </div>
  ))
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      className={`m-auto w-[calc(100%-1.5rem)] ${widths[size]} max-h-[calc(100dvh-2rem)] overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-300 shadow-[0_24px_60px_rgb(0_0_0/0.65)]`}
      aria-labelledby={titleId}
    >
      {inside}
    </dialog>
  )
}

/* ------------------------------------------------------------- confirm dialog */

interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  danger?: boolean
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>
const ConfirmCtx = createContext<ConfirmFn>(async () => false)

/** In-app replacement for window.confirm (which sandboxed pages may block). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null)
  const confirm = useCallback<ConfirmFn>((o) => new Promise((resolve) => setState({ ...o, resolve })), [])
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Dialog
        open={!!state}
        onClose={() => close(false)}
        title={state?.title ?? ''}
        size="sm"
        footer={
          <>
            <Button onClick={() => close(false)}>Cancel</Button>
            <Button variant={state?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
              {state?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        <div className="text-[13.5px] text-zinc-300">{state?.message}</div>
      </Dialog>
    </ConfirmCtx.Provider>
  )
}

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmCtx)
}

/** Runs `fn` when `open` turns true (not on every render while open), e.g. to reset a form. */
export function useOnOpen(open: boolean, fn: () => void): void {
  const was = useRef(false)
  useEffect(() => {
    if (open && !was.current) fn()
    was.current = open
  })
}
