import { useEffect, useRef, useState } from 'react'

// Searching thousands of questions takes a moment on a slow device, so it waits for a pause in typing.
const PAUSE = 200

/** `value`, once it has stopped changing. An empty value is passed on at once. */
export function useSettled(value: string): string {
  const [settled, setSettled] = useState('')
  useEffect(() => {
    if (!value) return setSettled('')
    const t = window.setTimeout(() => setSettled(value), PAUSE)
    return () => window.clearTimeout(t)
  }, [value])
  return value ? settled : ''
}

/** A search box kept in the address: letters show at once, and the address (so the results) follows after a pause. */
export function useSearchBox(value: string, commit: (v: string) => void) {
  const [text, setText] = useState(value)
  const written = useRef(value)
  const latest = useRef(commit)
  latest.current = commit
  // The address changed by itself (a link, Back, "Clear filters"): show what it says.
  useEffect(() => {
    if (value === written.current) return
    written.current = value
    setText(value)
  }, [value])
  useEffect(() => {
    if (text === written.current) return
    const t = window.setTimeout(() => {
      written.current = text
      latest.current(text)
    }, PAUSE)
    return () => window.clearTimeout(t)
  }, [text])
  return [text, setText] as const
}
