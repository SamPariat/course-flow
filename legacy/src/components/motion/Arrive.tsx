import { useEffect, useRef, useState } from 'react'
import { motionLevel } from '../../lib/motion'

/**
 * Tells an element when it first comes into view: `data-arrive` (or another attribute) goes from "wait" to "go".
 * With animations off or calm nothing ever waits.
 */
export function useArrive<T extends HTMLElement>(margin = '0px 0px -8% 0px') {
  const ref = useRef<T>(null)
  const [state, setState] = useState<'wait' | 'go'>(() => (motionLevel() === 'full' && typeof IntersectionObserver === 'function' ? 'wait' : 'go'))
  useEffect(() => {
    const el = ref.current
    if (!el || state === 'go') return
    const seen = new IntersectionObserver((hits) => { if (hits.some((h) => h.isIntersecting)) setState('go') }, { rootMargin: margin })
    seen.observe(el)
    return () => seen.disconnect()
  }, [state, margin])
  return [ref, state] as const
}

/** For an element with a `.glow` inside: keeps the soft light under the pointer. */
export function followPointer(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const b = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--gx', `${(e.clientX - b.left).toFixed(0)}px`)
  e.currentTarget.style.setProperty('--gy', `${(e.clientY - b.top).toFixed(0)}px`)
}
