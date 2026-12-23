import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Play } from 'lucide-react'
import type { SubjectId, Topic } from '../../types/models'
import { useAppData } from '../../store/store'
import { setTopicStatus } from '../../store/actions'
import { useClassroomPlaylists } from '../../courseplanner/useClassroomPlaylists'
import { useSubjectNumbers } from '../../courseplanner/useSubjectNumbers'
import { statusOf } from '../../lib/derive'
import { lastAttemptByQuestion } from '../../lib/questions'
import { lectureName, lengthText } from '../../lib/classroom'
import { lectureTitle } from '../../lib/planWords'
import { sectionId, sectionTitle, useBookOrder } from '../../lib/bookQuestions'
import { aboutTopic, topicLectures } from '../../lib/topicWork'
import { plural } from '../../lib/text'
import { lectureLink, PaidTag } from '../classroom/shared'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

const link = 'flex min-h-11 items-center gap-3 px-3 py-2 text-[14px] hover:bg-white/[0.04]'

/** Above your notes: the lectures that teach this topic, its questions and its homework. */
export function TopicWork({ topic, subjectId }: { topic: Topic; subjectId: SubjectId }) {
  const data = useAppData()
  const toast = useToast()
  const lists = useClassroomPlaylists()
  const numbers = useSubjectNumbers({ books: false })?.(subjectId)
  const known = numbers?.units.map((u) => u.topicLecture[topic.id]).find(Boolean)
  const lectures = useMemo(() => (lists ? topicLectures(topic, lists.filter((r) => r.subjectId === subjectId), known) : undefined), [lists, topic, subjectId, known])
  const order = useBookOrder(true)
  const tried = useMemo(() => lastAttemptByQuestion(data.attempts), [data.attempts])
  const { sections, own } = useMemo(() => {
    const by = new Map<string, { title: string; about: string; ids: string[] }>()
    const own = data.questions.filter((q) => q.topicId === topic.id && q.type !== 'book')
    if (order) for (const q of data.questions) {
      if (q.subjectId !== subjectId || q.type !== 'book') continue
      const info = order.get(q.id)
      if (!info) continue
      const at = by.get(sectionId(info))
      if (at) at.ids.push(q.id)
      else { const title = sectionTitle(info); by.set(sectionId(info), { title, about: title.replace(/^[^,]*,/, ''), ids: [q.id] }) }
    }
    const all = [...by]
    return { sections: aboutTopic(topic, all.map(([, x]) => x.about)).slice(0, 6).map((i) => all[i]), own }
  }, [data.questions, order, topic, subjectId])
  const [homework, setHomework] = useState<{ id: string; title: string; done?: boolean; at: string }[]>([])
  const first = lectures?.[0]
  useEffect(() => {
    if (!first) { setHomework([]); return }
    let alive = true
    void import('../../courseplanner/CourseFlow').then((m) => {
      if (alive) setHomework((m.lectureMaterial(first.res.id, first.video) as { id: string; title: string; done?: boolean }[]).map((h) => ({ ...h, at: lectureLink(first.res.id, first.video.id) })))
    })
    return () => { alive = false }
  }, [first?.res.id, first?.video.id, data.coursePlan])

  const done = statusOf(data.progress, topic.id) === 'completed'
  const watched = !!lectures?.length && lectures.every((x) => x.video.done)
  if (!lectures) return <section aria-busy="true" className="card mt-5 p-5 text-[13px] text-zinc-500">Finding this topic’s lectures…</section>
  if (!lectures.length && !sections.length && !own.length) return null
  return (
    <section aria-label="Lectures and questions" className="card mt-5 space-y-4 p-4 sm:p-5">
      {watched && !done && (
        <p className="flex flex-wrap items-center justify-between gap-3 text-[14px] text-zinc-100">
          You have watched every lecture on this topic.
          <Button size="sm" onClick={() => { setTopicStatus(topic.id, 'completed'); toast('Topic done', 'success', { label: 'Undo', run: () => setTopicStatus(topic.id, 'in-progress') }) }}>Mark this topic done</Button>
        </p>
      )}
      {lectures.length > 0 && (
        <div>
          <h2 className="section-title mb-2">Lectures</h2>
          <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
            {lectures.map(({ res, video }) => (
              <li key={`${res.id}:${video.id}`}>
                <Link to={lectureLink(res.id, video.id)} className={link}>
                  {video.done ? <Check size={15} className="shrink-0 text-ok" aria-label="Watched" /> : <Play size={14} fill="currentColor" className="shrink-0 text-zinc-400" aria-hidden />}
                  <span className={`min-w-0 flex-1 ${video.done ? 'text-zinc-400' : 'text-zinc-100'}`}>{lectureTitle(lectureName(video.title).name)}<span className="block text-[12.5px] text-zinc-500">{res.title}</span></span>
                  {video.paid && <PaidTag />}
                  <span className="num shrink-0 text-[12.5px] text-zinc-400">{lengthText(video.sec)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(sections.length > 0 || own.length > 0) && (
        <div>
          <h2 className="section-title mb-2">Questions</h2>
          <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
            {own.length > 0 && <li><Link to={`/questions?subject=${subjectId}&topic=${encodeURIComponent(topic.id)}`} className={link}><span className="flex-1 text-zinc-100">Your own questions</span><span className="num text-[12.5px] text-zinc-400">{own.filter((q) => tried.has(q.id)).length} of {own.length} done</span></Link></li>}
            {sections.map(([id, s]) => (
              <li key={id}>
                <Link to={`/questions?subject=${subjectId}&section=${encodeURIComponent(id)}`} className={link}>
                  <span className="min-w-0 flex-1 text-zinc-100">{s.title}</span>
                  <span className="num shrink-0 text-[12.5px] text-zinc-400">{s.ids.some((x) => tried.has(x)) ? `${s.ids.filter((x) => tried.has(x)).length} of ${s.ids.length} done` : plural(s.ids.length, 'question')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {homework.length > 0 && (
        <p className="text-[13.5px] text-zinc-300">Homework: {homework.map((h, i) => <span key={h.id}>{i > 0 && ', '}<Link to={h.at} className="underline decoration-zinc-700 underline-offset-4 hover:text-zinc-50">{h.title}</Link>{h.done ? ' (done)' : ''}</span>)}</p>
      )}
    </section>
  )
}
