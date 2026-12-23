import { useEffect } from 'react'
import { getState } from '../../store/store'
import { reminderBody, reminderDue } from '../../lib/reminder'
import { todayKey, toDateKey } from '../../lib/dates'
import { useToast } from '../ui/Toast'

/** Which day this device was last reminded. Kept on the device: each one shows its own reminder. */
const SHOWN = 'studyhub.reminder.shown'

function read(): string | undefined {
  try {
    return localStorage.getItem(SHOWN) ?? undefined
  } catch {
    return undefined
  }
}

async function notify(body: string): Promise<void> {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    // phones only allow notifications from the service worker
    const worker = await navigator.serviceWorker?.getRegistration()
    if (worker) await worker.showNotification('CourseFlow', { body, tag: 'daily-study' })
    else new Notification('CourseFlow', { body, tag: 'daily-study' })
  } catch {
    // the message inside the app is still shown
  }
}

/** While the app is open, reminds you once a day at the time set in Settings. */
export function useDailyReminder(): void {
  const toast = useToast()
  useEffect(() => {
    const check = async () => {
      const { prefs, coursePlan } = getState()
      const now = new Date()
      if (!reminderDue(prefs.reminder, read(), now)) return
      try {
        localStorage.setItem(SHOWN, toDateKey(now))
      } catch {
        return // without the record it would repeat every half minute
      }
      // Course Planner is large, so it is only loaded at the moment it is needed.
      const plan = coursePlan ? await import('../../courseplanner/CourseFlow').then((m) => m.reminderPlan(), () => undefined) : undefined
      const body = reminderBody(plan, prefs.assessments, todayKey())
      toast(body, 'info')
      void notify(body)
    }
    void check()
    const timer = setInterval(() => void check(), 30_000)
    return () => clearInterval(timer)
  }, [toast])
}
