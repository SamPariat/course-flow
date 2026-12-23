/**
 * How much moves on the site: Full, Calm (only the small answers to your clicks) or Off. Until you choose, a device that
 * asks for less motion gets Off and every other gets Full.
 *
 * The choice is one of your settings; a copy sits in its own browser key so the homepage, which reads no study data, can
 * follow it too. The stylesheet (motion.css) reads the level from <html data-motion>.
 */
import { useSyncExternalStore } from 'react'

export type Motion = 'full' | 'calm' | 'off'
const LEVELS: Motion[] = ['full', 'calm', 'off']
const KEY = 'courseflow_motion'
const CHANGED = 'courseflow:motion'

const less = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The level for a saved choice (undefined while none was made). */
export const levelFor = (choice: unknown, wantsLess: boolean): Motion => (LEVELS.includes(choice as Motion) ? (choice as Motion) : wantsLess ? 'off' : 'full')

function saved(): string | null {
  try { return localStorage.getItem(KEY) } catch { return null }
}

export function motionLevel(): Motion {
  return (document.documentElement.dataset.motion as Motion | undefined) ?? 'off'
}

function show(choice: unknown) {
  const next = levelFor(choice, less())
  if (document.documentElement.dataset.motion === next) return
  document.documentElement.dataset.motion = next
  window.dispatchEvent(new Event(CHANGED))
}

/** Called with your setting whenever it may have changed. */
export function setMotion(choice: Motion | undefined): void {
  try {
    if (choice) localStorage.setItem(KEY, choice)
    else localStorage.removeItem(KEY)
  } catch { /* storage unavailable: the level still applies to this page */ }
  show(choice)
}

export function useMotion(): Motion {
  return useSyncExternalStore((on) => {
    window.addEventListener(CHANGED, on)
    return () => window.removeEventListener(CHANGED, on)
  }, motionLevel, () => 'off' as Motion)
}

/** Once, before the first draw. */
export function initMotion(): void {
  const root = document.documentElement
  show(saved())
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => show(saved()))
  // Nothing keeps moving in a tab you are not looking at.
  const away = () => { root.toggleAttribute('data-away', document.visibilityState === 'hidden') }
  document.addEventListener('visibilitychange', away)
  // A tick you have just made is drawn; the ones already there stay still. (The click on its way down, when the box
  // already shows the new state: React may put it back until the change is saved.)
  document.addEventListener('click', (e) => {
    const box = e.target
    if (!(box instanceof HTMLInputElement) || box.type !== 'checkbox' || motionLevel() === 'off') return
    box.removeAttribute('data-ticked')
    if (!box.checked) return
    void box.offsetWidth // starts the drawing again when the same box is ticked twice
    box.setAttribute('data-ticked', '')
    setTimeout(() => box.removeAttribute('data-ticked'), 700)
  }, true)
}
