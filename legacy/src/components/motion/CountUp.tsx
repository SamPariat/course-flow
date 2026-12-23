import { useLayoutEffect, useRef } from 'react'
import { motionLevel } from '../../lib/motion'

const counted = new Set<string>()
const DURATION = 750

/** A figure whose numbers count up the first time it is seen. The finished text is what is on the page before and after. */
export function CountUp({ text, id }: { text: string; id: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const node = ref.current?.firstChild
    if (!node || counted.has(id) || motionLevel() !== 'full' || !/[1-9]/.test(text)) return
    counted.add(id)
    const t0 = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / DURATION))
      const eased = 1 - (1 - k) ** 4
      node.nodeValue = k === 1 ? text : text.replace(/\d+(\.\d+)?/g, (n) => (Number(n) * eased).toFixed(n.split('.')[1]?.length ?? 0))
      if (k < 1) frame = requestAnimationFrame(draw)
    }
    draw(t0)
    return () => { cancelAnimationFrame(frame); node.nodeValue = text; if (performance.now() - t0 < 50) counted.delete(id) }
  }, [text, id])
  return <span ref={ref}>{text}</span>
}
