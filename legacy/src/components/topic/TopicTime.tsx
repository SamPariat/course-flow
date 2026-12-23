import { useEffect, useState } from 'react'
import type { Topic } from '../../types/models'
import { useAppData } from '../../store/store'
import { setTopicEstimate } from '../../store/actions'
import { hmToMin, minToHM } from '../../lib/duration'
import { topicEstimate } from '../../lib/workload'
import { useToast } from '../ui/Toast'

/** How long you expect a topic to take (h:mm). Study plans use it; every change is kept with the first figure. */
export function TopicTime({ topic }: { topic: Topic }) {
  const value = topicEstimate(useAppData().topicMeta[topic.id], topic)
  const [text, setText] = useState(minToHM(value))
  const toast = useToast()
  useEffect(() => setText(minToHM(value)), [value, topic.id])
  const save = () => {
    const m = hmToMin(text)
    if (m === undefined) {
      toast('Enter the estimate as h:mm', 'error')
      return setText(minToHM(value))
    }
    if (m !== value) {
      setTopicEstimate(topic.id, m)
      toast('Time estimate saved')
    }
  }
  return (
    <div className="flex items-center gap-2 text-[13px] text-zinc-400">
      <label htmlFor="topic-time">Time estimate</label>
      <input
        id="topic-time"
        className="field num h-8 w-20 text-right max-sm:h-11"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        title="h:mm, used by your study plans"
      />
    </div>
  )
}
