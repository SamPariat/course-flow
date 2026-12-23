import { useEffect, useRef, type ReactNode } from 'react'
import { useMotion } from '../../lib/motion'
import desk from '../../assets/landing/desk.webp'
import deskSmall from '../../assets/landing/desk-small.webp'

/** The desk picture's own size, and where the lamp's bulb is in it. */
const PICTURE = { w: 1072, h: 498 }
const BULB = { x: 668, y: 146 }

/**
 * The desk at night behind the headline. It starts dark, the lamp flickers on and its light spreads; then the desk moves
 * slightly in depth with the pointer and the lamplight leans toward it. All of it is decoration over one still picture.
 */
export function Hero({ children }: { children: ReactNode }) {
  const motion = useMotion()
  const section = useRef<HTMLElement>(null)
  const picture = useRef<HTMLDivElement>(null)

  // Where the bulb is on the page: the picture fills its box from the right, cropped to fit.
  useEffect(() => {
    const el = picture.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      const s = Math.max(w / PICTURE.w, h / PICTURE.h)
      el.style.setProperty('--lamp-s', s.toFixed(3))
      el.style.setProperty('--lamp-x', `${(w - (PICTURE.w - BULB.x) * s).toFixed(1)}px`)
      el.style.setProperty('--lamp-y', `${((h - PICTURE.h * s) / 2 + BULB.y * s).toFixed(1)}px`)
    }
    measure()
    const seen = new ResizeObserver(measure)
    seen.observe(el)
    return () => seen.disconnect()
  }, [])

  useEffect(() => {
    const el = section.current
    if (!el || motion !== 'full' || !matchMedia('(hover: hover) and (pointer: fine)').matches) return
    let frame = 0
    const to = { x: 0, y: 0 }
    const at = { x: 0, y: 0 }
    const step = () => {
      at.x += (to.x - at.x) * 0.08
      at.y += (to.y - at.y) * 0.08
      el.style.setProperty('--px', at.x.toFixed(4))
      el.style.setProperty('--py', at.y.toFixed(4))
      frame = Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.002 ? requestAnimationFrame(step) : 0
    }
    const go = (x: number, y: number) => { to.x = x; to.y = y; frame ||= requestAnimationFrame(step) }
    const move = (e: PointerEvent) => {
      const b = el.getBoundingClientRect()
      go(((e.clientX - b.left) / b.width) * 2 - 1, ((e.clientY - b.top) / b.height) * 2 - 1)
    }
    const rest = () => go(0, 0)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', rest)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', rest)
      el.style.removeProperty('--px')
      el.style.removeProperty('--py')
    }
  }, [motion])

  return (
    <section ref={section} className="relative overflow-x-clip">
      <div ref={picture} className="hero-desk relative overflow-hidden lg:absolute lg:inset-y-0 lg:right-0 lg:w-[64%]">
        <picture className="hero-depth block lg:h-full">
          <source media="(max-width: 767px)" srcSet={deskSmall} />
          <img
            src={desk}
            alt="A desk at night: a lamp, a laptop, books and a CourseFlow mug, with a note that reads plan, learn, track, achieve"
            width={PICTURE.w}
            height={PICTURE.h}
            fetchPriority="high"
            className="block h-auto w-full object-cover object-right lg:h-full"
          />
        </picture>
        <div aria-hidden className="hero-light hero-dark" />
        <div aria-hidden className="hero-lean pointer-events-none">
          <div className="hero-light hero-bulb" />
          <div className="hero-light hero-cone" />
        </div>
      </div>
      <div aria-hidden className="hero-light hero-spill" />
      {children}
    </section>
  )
}
