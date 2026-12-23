import { useEffect, useState } from 'react'
import { todayKey, untilNewDay } from './dates'

/** The study day it is now. A page left open overnight is drawn again when the next one begins. */
export function useToday(): string {
  const [day, setDay] = useState(todayKey)
  useEffect(() => {
    const check = () => setDay(todayKey())
    const id = setTimeout(check, untilNewDay() + 500)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [day])
  return day
}
