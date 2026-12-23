/**
 * A card that grows into the page it opens: the pressed card and the new page's main part share one name while the browser
 * moves between them. Where the browser cannot, or animations are not on Full, the link simply opens.
 */
import { useCallback, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { motionLevel } from './motion'

type Doc = Document & { startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void>; ready: Promise<void> } }

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const NAME = 'stage'

/** Put on the link: `const grow = useMorph()` … `onClick={(e) => grow(e, to, key)}`. The new page marks its part with data-stage={key}. */
export function useMorph() {
  const navigate = useNavigate()
  return useCallback((e: MouseEvent, to: string, key: string, before?: () => void) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const doc = document as Doc
    const from = e.currentTarget.closest<HTMLElement>('[data-morph]')
    if (!doc.startViewTransition || !from || motionLevel() !== 'full') return
    e.preventDefault()
    from.style.setProperty('view-transition-name', NAME)
    let stage: HTMLElement | null = null
    const clean = () => { from.style.removeProperty('view-transition-name'); stage?.style.removeProperty('view-transition-name') }
    const move = doc.startViewTransition(async () => {
      from.style.removeProperty('view-transition-name')
      if (before) { before(); await pause(0) }
      flushSync(() => { void navigate(to) })
      // The page may still be arriving; it is never held back longer than this.
      for (let waited = 0; waited < 300; waited += 15) {
        stage = document.querySelector(`[data-stage="${CSS.escape(key)}"]`)
        if (stage) break
        await pause(15)
      }
      stage?.style.setProperty('view-transition-name', NAME)
    })
    move.ready.catch(() => {})
    void move.finished.then(clean, clean)
  }, [navigate])
}
