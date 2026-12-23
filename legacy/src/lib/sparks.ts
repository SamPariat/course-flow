/** Short bursts of light. Each is a few small elements moved by the browser's own animations, gone when they end. */
import { motionLevel } from './motion'

const SILVER = ['#f4efe7', '#d0c9c0', '#fbf8f3']
const RED = ['#b34444', '#e07a74', '#7a2a2a']

function layer(): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.dataset.sparks = ''
  el.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:70;contain:strict'
  document.body.append(el)
  return el
}

function dot(parent: HTMLElement, x: number, y: number, size: number, colour: string, ring = false): HTMLElement {
  const el = document.createElement('i')
  el.style.cssText = `position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;border-radius:50%;opacity:0;${ring ? `border:2px solid ${colour}` : `background:${colour}`}`
  parent.append(el)
  return el
}

function finish(el: HTMLElement, animations: Animation[]) {
  void Promise.allSettled(animations.map((a) => a.finished)).then(() => el.remove())
}

/** A tick on a button: one ring, and with full motion a handful of sparks. */
export function tickBurst(at: DOMRect): void {
  const level = motionLevel()
  if (level === 'off' || !document.body.animate) return
  const el = layer()
  const x = at.left + at.width / 2
  const y = at.top + at.height / 2
  const all = [dot(el, x, y, 44, '#8fb39c', true).animate([{ opacity: 0.9, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' })]
  if (level === 'full') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const r = 30 + (i % 2) * 12
      all.push(dot(el, x, y, 4, i % 2 ? '#b0ccb9' : SILVER[0]).animate(
        [{ opacity: 1, transform: `translate(${Math.cos(a) * 10}px,${Math.sin(a) * 10}px) scale(1)` }, { opacity: 0, transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) scale(.2)` }],
        { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)' }))
    }
  }
  finish(el, all)
}

/** The day's list is done: silver and red sparks rise once across the page. */
export function risingSparks(): void {
  if (motionLevel() !== 'full' || !document.body.animate) return
  const el = layer()
  const w = innerWidth
  const h = innerHeight
  const all: Animation[] = []
  for (let i = 0; i < 46; i++) {
    const far = (i * 0.618) % 1 // spread evenly, without a pattern
    const drift = Math.sin(i * 2.4)
    const colour = (i % 3 ? SILVER : RED)[i % 3]
    const s = dot(el, w * (0.08 + far * 0.84), h + 10, 3 + (i % 4) * 1.6, colour)
    const up = h * (0.45 + ((i * 0.37) % 1) * 0.5)
    all.push(s.animate([
      { opacity: 0, transform: 'translate(0,0) scale(.4)' },
      { opacity: 1, transform: `translate(${drift * 30}px,${-up * 0.35}px) scale(1)`, offset: 0.25 },
      { opacity: 0.9, transform: `translate(${-drift * 24}px,${-up * 0.75}px) scale(.9)`, offset: 0.65 },
      { opacity: 0, transform: `translate(${drift * 46}px,${-up}px) scale(.2)` },
    ], { duration: 1700 + (i % 7) * 160, delay: (i % 12) * 55, easing: 'cubic-bezier(.2,.7,.3,1)' }))
  }
  finish(el, all)
}
