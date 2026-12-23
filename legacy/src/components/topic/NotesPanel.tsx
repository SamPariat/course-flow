import { useEffect, useRef, useState } from 'react'
import type { ID } from '../../types/models'
import { useSlice } from '../../store/store'
import { saveNote } from '../../store/actions'
import { timeAgo } from '../../lib/dates'
import { Markdown } from '../ui/Markdown'

/** Personal notes for a topic. Saved automatically while typing. */
export function NotesPanel({ topicId, focus }: { topicId: ID; focus?: boolean }) {
  const note = useSlice('notes')[topicId]
  const [text, setText] = useState(note?.text ?? '')
  const [pending, setPending] = useState(false)
  const [preview, setPreview] = useState(!focus && !!note?.text.trim())
  const latest = useRef(text)
  latest.current = text
  const typed = useRef(false)
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (focus) area.current?.focus() }, [focus])
  // Changed somewhere else (another tab, a restored backup): show that, unless you are typing here.
  useEffect(() => { if (!pending) { setText(note?.text ?? ''); typed.current = false } }, [note?.text]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pending) return
    const t = setTimeout(() => {
      saveNote(topicId, text)
      setPending(false)
    }, 600)
    return () => clearTimeout(t)
  }, [text, pending, topicId])

  // Save whatever is left when the panel closes or the topic changes.
  useEffect(() => () => { if (typed.current) saveNote(topicId, latest.current) }, [topicId])

  return (
    <section aria-label="My notes" className="card flex flex-col p-3">
      <div className="mb-2 flex items-center gap-2 px-1">
        <h2 className="section-title flex-1">My notes</h2>
        <button type="button" className="text-[12px] font-medium text-zinc-400 hover:text-zinc-100 max-md:min-h-11" onClick={() => setPreview((v) => !v)}>
          {preview ? 'Edit' : 'Preview'}
        </button>
      </div>
      {preview ? (
        <div className="min-h-40 px-1 py-1">{text.trim() ? <Markdown text={text} /> : <p className="text-sm text-zinc-400">No notes yet.</p>}</div>
      ) : (
        <textarea
          ref={area}
          aria-label="My notes for this topic"
          className="field ruled min-h-36 resize-y py-1 text-[15px]"
          placeholder="Write your own notes for this topic. They save automatically."
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setPending(true)
            typed.current = true
          }}
        />
      )}
      <p className="mt-1.5 px-1 text-[12px] text-zinc-500" aria-live="polite">
        {pending ? 'Saving…' : note ? `Saved ${timeAgo(note.updatedAt)}` : 'Markdown and $maths$ supported.'}
      </p>
    </section>
  )
}
