import { createContext, useContext } from 'react'

export interface LayoutCtx {
  /** Distraction-free reading: hides the sidebar and title bar. */
  focus: boolean
  setFocus: (v: boolean) => void
  openSearch: (query?: string) => void
  openCommands: () => void
  openHelp: () => void
  /** Quick-add dialogs available everywhere: a task, or study time entered by hand. */
  openQuick: (kind: 'task' | 'log') => void
}

export const LayoutContext = createContext<LayoutCtx>({ focus: false, setFocus: () => {}, openSearch: () => {}, openCommands: () => {}, openHelp: () => {}, openQuick: () => {} })

export function useLayout(): LayoutCtx {
  return useContext(LayoutContext)
}
