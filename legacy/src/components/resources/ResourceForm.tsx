import { keepFile, MAX_FILE_BYTES } from '../../lib/ownFiles'
import { useMemo, useState } from 'react'
import type { ItemStatus, Priority, Resource, ResourceType } from '../../types/models'
import { addVideos, saveResource } from '../../store/actions'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Field, Select } from '../ui/Primitives'
import { LocationFields, type Location } from '../common/LocationFields'
import { useToast } from '../ui/Toast'
import { ITEM_STATUS_LABEL, RESOURCE_TYPE_LABEL, RESOURCE_TYPES, TYPE_FIELDS } from './resourceMeta'
import { fmtH, hmToMin, minToHM, parseTitledDurations } from '../../lib/duration'
import { isHttpUrl } from '../../lib/text'
import { PRIORITY_LABEL } from '../../lib/workload'

const MIN_PER_PAGE = 5
const MIN_PER_QUESTION = 12

interface Draft {
  type: ResourceType
  title: string
  loc: Location
  url: string
  fileRef: string
  duration: string
  chapter: string
  pages: string
  questions: string
  priority: Priority
  status: ItemStatus
  notes: string
  videos: string
}

function toDraft(r?: Partial<Resource>): Draft {
  return {
    type: r?.type ?? 'video',
    title: r?.title ?? '',
    loc: { subjectId: r?.subjectId, unitId: r?.unitId, topicId: r?.topicId },
    url: r?.url ?? '',
    fileRef: r?.fileRef ?? '',
    duration: r?.durationMin ? minToHM(r.durationMin) : '',
    chapter: r?.chapter ?? '',
    pages: r?.pages ? String(r.pages) : '',
    questions: r?.questions ? String(r.questions) : '',
    priority: r?.priority ?? 'normal',
    status: r?.status ?? 'not-started',
    notes: r?.notes ?? '',
    videos: '',
  }
}

/** Add or edit a resource. Nothing is filled in automatically: every field is what you enter. */
export function ResourceFormDialog({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Partial<Resource> }) {
  const toast = useToast()
  const [d, setD] = useState<Draft>(toDraft(initial))
  const [error, setError] = useState<string>()
  const [file, setFile] = useState<File>()
  useOnOpen(open, () => {
    setD(toDraft(initial))
    setError(undefined)
    setFile(undefined)
  })
  const editing = !!initial?.id
  const f = TYPE_FIELDS[d.type]
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }))
  const parsedVideos = useMemo(() => (d.type === 'playlist' ? parseTitledDurations(d.videos) : []), [d.type, d.videos])

  const save = () => {
    if (!d.title.trim()) return setError('Give the resource a name.')
    if (!d.loc.subjectId) return setError('Choose the subject it belongs to.')
    if (d.url.trim() && !isHttpUrl(d.url.trim())) return setError('The link must start with http:// or https://')
    const durationMin = d.type === 'playlist' ? undefined : d.duration.trim() ? hmToMin(d.duration) : undefined
    if (d.type !== 'playlist' && d.duration.trim() && durationMin === undefined) return setError('Enter the duration as h:mm (for example 1:30) or as "45 min".')
    const num = (v: string) => (v.trim() && Number(v) > 0 ? Math.round(Number(v)) : undefined)
    const id = saveResource({
      id: initial?.id,
      type: d.type,
      title: d.title.trim(),
      subjectId: d.loc.subjectId,
      unitId: d.loc.unitId,
      topicId: d.loc.topicId,
      url: f.url ? d.url.trim() || undefined : undefined,
      fileRef: f.file ? d.fileRef.trim() || undefined : undefined,
      durationMin,
      chapter: f.chapter ? d.chapter.trim() || undefined : undefined,
      pages: f.pages ? num(d.pages) : undefined,
      questions: f.questions ? num(d.questions) : undefined,
      priority: d.priority,
      status: d.status,
      notes: d.notes.trim() || undefined,
      videos: initial?.videos,
    })
    if (d.type === 'playlist' && parsedVideos.length) addVideos(id, parsedVideos)
    if (f.file && file) keepFile(id, file).catch((e: Error) => toast(`Saved, but the file could not be kept: ${e.message}`, 'error'))
    toast(editing ? 'Resource saved' : 'Resource added')
    onClose()
  }

  const estimateFrom = d.type === 'questions' && Number(d.questions) > 0
    ? { label: `${d.questions} questions × ${MIN_PER_QUESTION} min`, min: Number(d.questions) * MIN_PER_QUESTION }
    : f.pages && Number(d.pages) > 0
      ? { label: `${d.pages} pages × ${MIN_PER_PAGE} min`, min: Number(d.pages) * MIN_PER_PAGE }
      : undefined

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? 'Edit resource' : 'Add a resource'}
      size="lg"
      footer={
        <>
          {error && <p role="alert" className="mr-auto text-[12.5px] text-bad">{error}</p>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{editing ? 'Save' : 'Add resource'}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
          <Field label="Type" htmlFor="res-type">
            <Select id="res-type" value={d.type} onChange={(e) => set({ type: e.target.value as ResourceType })} disabled={editing && initial?.type === 'playlist'}>
              {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{RESOURCE_TYPE_LABEL[t]}</option>)}
            </Select>
          </Field>
          <Field label="Name" htmlFor="res-title">
            <input id="res-title" className="field" value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder={d.type === 'playlist' ? 'e.g. OS full course' : 'e.g. Lecture 12: Paging'} autoFocus />
          </Field>
        </div>
        <LocationFields value={d.loc} onChange={(loc) => set({ loc })} />
        {(f.url || f.file) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {f.url && (
              <Field label={d.type === 'playlist' ? 'Playlist link (optional)' : 'Link (optional)'} htmlFor="res-url">
                <input id="res-url" className="field" inputMode="url" value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://" />
              </Field>
            )}
            {f.file && (
              <Field label="File on your device (optional)" htmlFor="res-file" hint="Choose a file (up to 25 MB) to open it from here. It stays in this browser only: not synced or backed up, and removed when you sign out.">
                <div className="flex gap-1.5">
                  <input id="res-file" className="field" value={d.fileRef} onChange={(e) => set({ fileRef: e.target.value })} placeholder="e.g. galvin-ch8.pdf" />
                  <label className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-md border border-zinc-700 bg-raised px-2.5 text-[12.5px] text-zinc-200 hover:bg-zinc-800">
                    Choose
                    <input
                      type="file"
                      className="sr-only"
                      onChange={(e) => {
                        const chosen = e.target.files?.[0]
                        if (!chosen) return
                        if (chosen.size > MAX_FILE_BYTES) {
                          setError('That file is larger than 25 MB, so it cannot be kept here. You can still type its name.')
                          return setFile(undefined)
                        }
                        setError(undefined)
                        setFile(chosen)
                        set({ fileRef: chosen.name })
                      }}
                    />
                  </label>
                </div>
              </Field>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-4">
          {d.type !== 'playlist' && (
            <Field label={f.durationLabel} htmlFor="res-dur" hint={estimateFrom ? <button type="button" className="text-accent-400 hover:underline" onClick={() => set({ duration: minToHM(estimateFrom.min) })}>Use {estimateFrom.label} = {fmtH(estimateFrom.min)}</button> : 'h:mm'}>
              <input id="res-dur" className="field num" value={d.duration} onChange={(e) => set({ duration: e.target.value })} placeholder="1:30" />
            </Field>
          )}
          {f.chapter && (
            <Field label="Chapter (optional)" htmlFor="res-ch">
              <input id="res-ch" className="field" value={d.chapter} onChange={(e) => set({ chapter: e.target.value })} placeholder="e.g. 8.4" />
            </Field>
          )}
          {f.pages && (
            <Field label="Pages (optional)" htmlFor="res-pages">
              <input id="res-pages" className="field num" inputMode="numeric" value={d.pages} onChange={(e) => set({ pages: e.target.value.replace(/[^\d]/g, '') })} />
            </Field>
          )}
          {f.questions && (
            <Field label="Questions (optional)" htmlFor="res-q">
              <input id="res-q" className="field num" inputMode="numeric" value={d.questions} onChange={(e) => set({ questions: e.target.value.replace(/[^\d]/g, '') })} />
            </Field>
          )}
          <Field label="Priority" htmlFor="res-pri">
            <Select id="res-pri" value={d.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
              {(['high', 'normal', 'low'] as Priority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </Select>
          </Field>
          {d.type !== 'playlist' && (
            <Field label="Status" htmlFor="res-status">
              <Select id="res-status" value={d.status} onChange={(e) => set({ status: e.target.value as ItemStatus })}>
                {(Object.keys(ITEM_STATUS_LABEL) as ItemStatus[]).map((s) => <option key={s} value={s}>{ITEM_STATUS_LABEL[s]}</option>)}
              </Select>
            </Field>
          )}
        </div>
        {d.type === 'playlist' && (
          <Field
            label={editing ? 'Add more videos (optional)' : 'Videos (optional)'}
            htmlFor="res-videos"
            hint={parsedVideos.length ? `${parsedVideos.length} videos, ${fmtH(parsedVideos.reduce((n, v) => n + (v.sec ?? 0), 0) / 60)} in all${parsedVideos.some((v) => !v.sec) ? `; ${parsedVideos.filter((v) => !v.sec).length} without a length yet` : ''}.` : 'One video per line, with its length at the end: "Paging basics 14:32". You can also add and edit videos later.'}
          >
            <textarea id="res-videos" className="field min-h-[110px] font-mono text-[12.5px]" value={d.videos} onChange={(e) => set({ videos: e.target.value })} placeholder={'1. Introduction 8:15\n2. Process states 21:04\n3. Scheduling (1:02:40)'} />
          </Field>
        )}
        <Field label="Notes (optional)" htmlFor="res-notes">
          <textarea id="res-notes" className="field min-h-[56px]" value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </Dialog>
  )
}
