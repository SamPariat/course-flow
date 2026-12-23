import { useLayoutEffect, useRef } from 'react'

/**
 * The marker behind (or, as a `line`, under) the chosen item of a group: it slides from the old choice to the new one.
 * Put it first inside the positioned group and mark the chosen item with data-on.
 */
export function Glide({ className, line }: { className: string; line?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const placed = useRef(false)
  const place = (slide: boolean) => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    const on = box.querySelector<HTMLElement>('[data-on]')
    if (!on || !on.offsetWidth) { el.style.opacity = '0'; placed.current = false; return }
    // Measured on the page, so it also works when the item sits inside something else in the group.
    const a = on.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const x = a.left - b.left - box.clientLeft + box.scrollLeft
    const y = a.top - b.top - box.clientTop + box.scrollTop + (line ? a.height - 2 : 0)
    if (!slide || !placed.current) el.style.transition = 'none'
    el.style.opacity = '1'
    el.style.width = `${a.width}px`
    el.style.height = line ? '2px' : `${a.height}px`
    el.style.transform = `translate(${x}px, ${y}px)`
    if (el.style.transition) { void el.offsetWidth; el.style.transition = '' }
    placed.current = true
  }
  useLayoutEffect(() => { place(true) })
  useLayoutEffect(() => {
    const box = ref.current?.parentElement
    if (!box) return
    const seen = new ResizeObserver(() => place(false))
    seen.observe(box)
    return () => seen.disconnect()
  }, [])
  return <span ref={ref} aria-hidden data-glide className={`glide pointer-events-none absolute top-0 left-0 opacity-0 ${className}`} />
}
