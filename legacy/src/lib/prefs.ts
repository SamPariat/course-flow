import { useEffect } from 'react'
import type { Preferences } from '../types/models'
import { setMotion } from './motion'
import { useSlice } from '../store/store'

const SIZE: Record<Preferences['fontSize'], string> = { sm: '14px', md: '15px', lg: '16.5px', xl: '18px' }
const LEADING: Record<Preferences['lineHeight'], string> = { compact: '1.5', normal: '1.65', relaxed: '1.85' }
const WIDTH: Record<Preferences['readingWidth'], string> = { narrow: '38rem', normal: '46rem', wide: '60rem' }

/** Applies reading preferences (notes and topic content) as CSS variables. The interface itself is always dark. */
export function applyPrefs(p: Preferences): void {
  const r = document.documentElement
  r.classList.add('dark')
  setMotion(p.motion)
  r.style.setProperty('--read-size', SIZE[p.fontSize] ?? SIZE.md)
  r.style.setProperty('--read-leading', LEADING[p.lineHeight] ?? LEADING.normal)
  r.style.setProperty('--read-font', p.readingFont === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)')
  r.style.setProperty('--read-width', WIDTH[p.readingWidth] ?? WIDTH.normal)
}

export function usePrefsEffect(): void {
  const prefs = useSlice('prefs')
  useEffect(() => applyPrefs(prefs), [prefs])
}
