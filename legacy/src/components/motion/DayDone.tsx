import { useEffect, useRef } from 'react'
import { useSlice } from '../../store/store'
import { risingSparks } from '../../lib/sparks'
import { useToast } from '../ui/Toast'

/** Watches your ticks from anywhere on the site: when the last of today's list is ticked, says so and lets the sparks rise. */
export function DayDone() {
  const plan = useSlice('coursePlan')
  const toast = useToast()
  const was = useRef(plan)
  useEffect(() => {
    const before = was.current
    was.current = plan
    if (!before || !plan || before === plan || (before.watched === plan.watched && before.sectionPlan === plan.sectionPlan)) return
    let alive = true
    void import('../../courseplanner/CourseFlow').then((m) => {
      const then = m.todayLeft(before) as { total: number; left: number }
      const now = m.todayLeft(plan) as { total: number; left: number }
      if (!alive || !now.total || now.left || !then.left || then.total !== now.total) return
      document.documentElement.setAttribute('data-flare', '')
      setTimeout(() => document.documentElement.removeAttribute('data-flare'), 2600)
      risingSparks()
      toast("Today's list is finished")
    }).catch(() => undefined)
    return () => { alive = false }
  }, [plan, toast])
  return null
}
