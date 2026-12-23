import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { SubjectId, Syllabus, Topic, Unit } from '../../types/models'
import { syllabusEdit } from '../../store/actions'
import { Button, IconButton } from '../ui/Button'
import { EditableText } from '../ui/EditableText'
import { useConfirm } from '../ui/Dialog'
import { Badge } from '../ui/Primitives'

function AddInline({ label, fields, onAdd }: { label: string; fields: { key: string; placeholder: string; required?: boolean; className?: string }[]; onAdd: (v: Record<string, string>) => void }) {
  const [open, setOpen] = useState(false)
  const [v, setV] = useState<Record<string, string>>({})
  if (!open)
    return (
      <Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setOpen(true)}>
        {label}
      </Button>
    )
  const ok = fields.every((f) => !f.required || v[f.key]?.trim())
  const submit = () => {
    if (!ok) return
    onAdd(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.replace(/\s+/g, ' ').trim()])))
    setV({})
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 p-2 dark:bg-zinc-950/50"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {fields.map((f, i) => (
        <input
          key={f.key}
          autoFocus={i === 0}
          className={`field h-8 py-1 text-sm ${f.className ?? 'min-w-40 flex-1'}`}
          placeholder={f.placeholder}
          aria-label={f.placeholder}
          value={v[f.key] ?? ''}
          onChange={(e) => setV((o) => ({ ...o, [f.key]: e.target.value }))}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        />
      ))}
      <Button size="sm" variant="primary" type="submit" disabled={!ok}>
        Add
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Done
      </Button>
    </form>
  )
}

function TopicEditor({ s, unit, units, t, i }: { s: SubjectId; unit: Unit; units: Unit[]; t: Topic; i: number }) {
  const confirm = useConfirm()
  return (
    <li className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-2 dark:border-zinc-800 dark:bg-zinc-950/40">
      <div className="flex flex-wrap items-center gap-1">
        <EditableText className="w-16" label="Number" placeholder="No." required={false} value={t.number ?? ''} onCommit={(v) => syllabusEdit.updateTopic(s, t.id, { number: v || undefined })} />
        <EditableText className="min-w-48 flex-1 font-medium" label="Topic title" value={t.title} onCommit={(v) => syllabusEdit.updateTopic(s, t.id, { title: v })} />
        <div className="flex items-center">
          <IconButton size="sm" label="Move topic up" disabled={i === 0} onClick={() => syllabusEdit.moveTopic(s, unit.id, t.id, -1)}>
            <ArrowUp size={14} />
          </IconButton>
          <IconButton size="sm" label="Move topic down" disabled={i === unit.topics.length - 1} onClick={() => syllabusEdit.moveTopic(s, unit.id, t.id, 1)}>
            <ArrowDown size={14} />
          </IconButton>
          {units.length > 1 && (
            <select
              aria-label="Move topic to another unit"
              title="Move to another unit"
              className="h-7 max-w-28 rounded-md border border-zinc-200 bg-transparent px-1 text-[12px] text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
              value=""
              onChange={(e) => e.target.value && syllabusEdit.moveTopicToUnit(s, t.id, e.target.value)}
            >
              <option value="">Move to…</option>
              {units
                .filter((u) => u.id !== unit.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
            </select>
          )}
          <IconButton
            size="sm"
            label="Delete topic"
            onClick={async () => {
              if (await confirm({ title: 'Delete this topic?', message: `“${t.title}” will be removed from the syllabus. Your notes and study material for it stay in your saved data, but are no longer shown.`, confirmLabel: 'Delete', danger: true }))
                syllabusEdit.deleteTopic(s, t.id)
            }}
          >
            <Trash2 size={14} />
          </IconButton>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 pl-1">
        <span className="text-[12px] text-zinc-500">Group heading</span>
        <EditableText className="min-w-40 flex-1 text-[13px]" label="Group heading" placeholder="none" required={false} value={t.group ?? ''} onCommit={(v) => syllabusEdit.updateTopic(s, t.id, { group: v || undefined })} />
        {t.origin === 'manual' && <Badge tone="blue">Added by you</Badge>}
      </div>
      <ul className="mt-1 space-y-0.5 pl-6">
        {t.subtopics.map((st, j) => (
          <li key={st.id} className="flex items-center gap-1">
            <span className="text-zinc-400">–</span>
            <EditableText className="min-w-40 flex-1 text-[13px]" label="Subtopic" value={st.title} onCommit={(v) => syllabusEdit.updateSubtopic(s, t.id, st.id, v)} />
            <IconButton size="sm" label="Move subtopic up" disabled={j === 0} onClick={() => syllabusEdit.moveSubtopic(s, t.id, st.id, -1)}>
              <ArrowUp size={13} />
            </IconButton>
            <IconButton size="sm" label="Move subtopic down" disabled={j === t.subtopics.length - 1} onClick={() => syllabusEdit.moveSubtopic(s, t.id, st.id, 1)}>
              <ArrowDown size={13} />
            </IconButton>
            <IconButton size="sm" label="Delete subtopic" onClick={() => syllabusEdit.deleteSubtopic(s, t.id, st.id)}>
              <Trash2 size={13} />
            </IconButton>
          </li>
        ))}
        <li>
          <AddInline label="Add subtopic" fields={[{ key: 'title', placeholder: 'Subtopic', required: true }]} onAdd={(v) => syllabusEdit.addSubtopic(s, t.id, v.title)} />
        </li>
      </ul>
    </li>
  )
}

/** Edit units, topics and subtopics. Every change is the owner's own; the imported source text is kept separately. */
export function SyllabusEditor({ subjectId, syllabus }: { subjectId: SubjectId; syllabus?: Syllabus }) {
  const confirm = useConfirm()
  const units = syllabus?.units ?? []
  return (
    <div className="space-y-4">
      {units.map((u, i) => (
        <section key={u.id} className="card card-pad">
          <div className="flex flex-wrap items-center gap-1">
            <EditableText className="w-28 text-[13px] font-semibold" label="Unit label" value={u.label} onCommit={(v) => syllabusEdit.updateUnit(subjectId, u.id, { label: v })} />
            <EditableText className="min-w-48 flex-1 font-semibold" label="Unit title" placeholder="Unit title" required={false} value={u.title} onCommit={(v) => syllabusEdit.updateUnit(subjectId, u.id, { title: v })} />
            <EditableText className="w-24 text-[13px]" label="Hours" placeholder="Hours" required={false} value={u.hours ?? ''} onCommit={(v) => syllabusEdit.updateUnit(subjectId, u.id, { hours: v || undefined })} />
            <IconButton size="sm" label="Move unit up" disabled={i === 0} onClick={() => syllabusEdit.moveUnit(subjectId, u.id, -1)}>
              <ArrowUp size={14} />
            </IconButton>
            <IconButton size="sm" label="Move unit down" disabled={i === units.length - 1} onClick={() => syllabusEdit.moveUnit(subjectId, u.id, 1)}>
              <ArrowDown size={14} />
            </IconButton>
            <IconButton
              size="sm"
              label="Delete unit"
              onClick={async () => {
                if (await confirm({ title: `Delete ${u.label}?`, message: `This removes the unit and its ${u.topics.length} topics from the syllabus.`, confirmLabel: 'Delete unit', danger: true }))
                  syllabusEdit.deleteUnit(subjectId, u.id)
              }}
            >
              <Trash2 size={14} />
            </IconButton>
          </div>
          <ol className="mt-3 space-y-2">
            {u.topics.map((t, j) => (
              <TopicEditor key={t.id} s={subjectId} unit={u} units={units} t={t} i={j} />
            ))}
          </ol>
          <div className="mt-2">
            <AddInline
              label="Add topic"
              fields={[
                { key: 'title', placeholder: 'Topic title', required: true },
                { key: 'group', placeholder: 'Group heading (optional)', className: 'w-52' },
              ]}
              onAdd={(v) => syllabusEdit.addTopic(subjectId, u.id, v.title, v.group)}
            />
          </div>
        </section>
      ))}
      <AddInline
        label="Add unit"
        fields={[
          { key: 'label', placeholder: 'Label, e.g. Unit 1', required: true, className: 'w-40' },
          { key: 'title', placeholder: 'Unit title' },
        ]}
        onAdd={(v) => syllabusEdit.addUnit(subjectId, v.label, v.title ?? '')}
      />
    </div>
  )
}
