import { useEffect, useState } from 'react'
import { useSlice } from '../store/store'
import { copyLectures, lectureKey } from '../store/actions'
import type { Resource } from '../types/models'

/**
 * Your playlists plus the Course Planner's courses, each as a playlist. The planner is loaded on demand (it is large), so this is
 * `undefined` for a moment. If it cannot be loaded you still get your own playlists.
 */
export function useClassroomPlaylists(): Resource[] | undefined {
  const resources = useSlice('resources')
  const plan = useSlice('coursePlan')
  const [lists, setLists] = useState<Resource[] | undefined>(undefined)
  useEffect(() => {
    let alive = true
    const own = resources.filter((r) => r.type === 'playlist' && (r.videos?.length ?? 0) > 0)
    import('./CourseFlow')
      .then((m) => {
        if (!alive) return
        const all = m.classroomPlaylists(own) as Resource[]
        for (const r of all) {
          if (!r.sameAs) continue
          const course = r.sameAs
          const pairs = (r.videos ?? []).flatMap((v) => { const videoId = m.lectureInCourse(course.slice(5), v.url); return videoId ? [{ from: lectureKey(r.id, v.id), resId: course, videoId }] : [] })
          copyLectures(pairs, `${r.id}>${course}`)
        }
        setLists(all)
      })
      .catch(() => { if (alive) setLists(own) })
    return () => { alive = false }
  }, [resources, plan])
  return lists
}
