import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { motionLevel } from '../../lib/motion'
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react'

type Tone = 'success' | 'error' | 'info'
interface ToastAction { label: string; run: () => void }
interface Toast { id: number; text: string; tone: Tone; action?: ToastAction; leaving?: boolean }
/** With an action (such as Undo) the message stays longer, so there is time to press it. */
type ToastFn = (text: string, tone?: Tone, action?: ToastAction) => void
const Ctx = createContext<ToastFn>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const n = useRef(0)
  // It glides away before it is gone.
  const drop = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), motionLevel() === 'off' ? 0 : 190)
  }, [])
  const push = useCallback<ToastFn>((text, tone = 'success', action) => {
    const id = ++n.current
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }])
    setTimeout(() => drop(id), action ? 12_000 : 3200)
  }, [drop])
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] sm:bottom-6 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`${t.leaving ? 'toast-out' : 'toast-in pointer-events-auto'} flex max-w-md items-center gap-2 rounded-full border border-zinc-700 bg-raised px-4 py-2 text-[13px] text-zinc-100 shadow-[0_10px_30px_rgb(0_0_0/0.55)]`}
          >
            {t.tone === 'success' && <CheckCircle2 size={16} className="shrink-0 text-ok" />}
            {t.tone === 'error' && <AlertTriangle size={16} className="shrink-0 text-bad" />}
            {t.tone === 'info' && <Info size={16} className="shrink-0 text-accent-400" />}
            <span>{t.text}</span>
            {t.action && (
              <button type="button" className="-my-1 -mr-2 ml-1 min-h-8 rounded-full px-3 font-semibold text-accent-300 hover:bg-white/[0.06] hover:text-zinc-50 max-md:min-h-11"
                onClick={() => { t.action!.run(); drop(t.id) }}>
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useToast(): ToastFn {
  return useContext(Ctx)
}
