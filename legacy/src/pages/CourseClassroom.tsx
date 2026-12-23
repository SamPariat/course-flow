import { useSearchParams } from 'react-router-dom'
import { useAppData } from '../store/store'
import { useClassroomPlaylists } from '../courseplanner/useClassroomPlaylists'
import { Tabs } from '../components/ui/Primitives'
import { Playlists } from '../components/classroom/Playlists'
import { NotesView } from '../components/classroom/NotesView'
import { countNotes } from '../lib/notebook'
import { LectureList } from '../components/classroom/LectureList'
import { Classroom } from './Classroom'
import { Resources } from './Resources'

export type ClassroomView = 'playlists' | 'notes' | 'library' | 'bookmarks'

/**
 * Course Classroom: everything about the courses you are taking, in one place. It opens on your playlists; a playlist
 * lists its lectures (`?r=`), and a lecture opens the player (`?r=&v=`; `view=watch` carries on where you were). Notes
 * gathers everything you wrote. Library and Bookmarks are the books, notes and saved items you add yourself.
 */
export function CourseClassroom() {
  const data = useAppData()
  const [params, setParams] = useSearchParams()
  const lists = useClassroomPlaylists()
  const asked = params.get('view')

  if (params.has('v') || asked === 'watch') return <Classroom />
  const loading = <p role="status" className="py-10 text-center text-[13.5px] text-zinc-500">Loading lectures…</p>
  const rid = params.get('r')
  if (rid) {
    if (!lists) return loading
    const res = lists.find((x) => x.id === rid)
    if (res) return <LectureList key={res.id} res={res} />
  }

  const view: ClassroomView = asked === 'library' || asked === 'bookmarks' || asked === 'notes' ? asked : 'playlists'
  const go = (v: ClassroomView) => setParams((p) => { const n = new URLSearchParams(); n.set('view', v); const s = p.get('subject'); if (s) n.set('subject', s); return n }, { replace: true })

  return (
    <div>
      <div className="mb-4">
        <h1 className="page-title mb-2">Course Classroom</h1>
        <Tabs<ClassroomView>
          value={view}
          onChange={go}
          tabs={[
            { value: 'playlists', label: 'Playlists', count: lists?.length },
            { value: 'notes', label: 'Notes', count: countNotes(data) },
            { value: 'library', label: 'Library', count: data.resources.length },
            { value: 'bookmarks', label: 'Bookmarks', count: data.bookmarks.length },
          ]}
        />
      </div>
      {view === 'library' || view === 'bookmarks' ? <Resources tab={view} /> : !lists ? loading : view === 'notes' ? <NotesView lists={lists} /> : <Playlists lists={lists} />}
    </div>
  )
}
