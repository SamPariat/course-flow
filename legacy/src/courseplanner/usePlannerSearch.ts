import { useEffect, useState } from 'react'
import { useSlice } from '../store/store'
import type { SearchEntry } from '../lib/search'

/** The planner's lectures, homework and sections for site search. Loaded on demand, and only while `wanted`. */
export function usePlannerSearch(wanted = true): SearchEntry[] {
  const plan = useSlice('coursePlan')
  const [entries, setEntries] = useState<SearchEntry[]>([])
  useEffect(() => {
    if (!wanted) return
    let alive = true
    import('./CourseFlow')
      .then((m) => { if (alive) setEntries(m.plannerSearchEntries() as SearchEntry[]) })
      .catch(() => { /* search still covers everything else */ })
    return () => { alive = false }
  }, [plan, wanted])
  return entries
}
