/** A subject's assignments, tests and marks: the list, the total so far, and the form to add or change one. */
import { useState, type FormEvent } from 'react'
import { ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAppData } from '../../store/store'
import { removeAssessment, saveAssessment } from '../../store/actions'
import { ASSESSMENT_KINDS, assessmentsFor, KIND_LABEL, marksTotal } from '../../lib/assessments'
import { fmtDay, todayKey } from '../../lib/dates'
import type { Assessment, AssessmentKind, SubjectId } from '../../types/models'
import { Button, ButtonLink } from '../ui/Button'
import { Badge, EmptyState, Field, Select } from '../ui/Primitives'
import { Dialog, useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'

interface Draft { id?: string; title: string; kind: AssessmentKind; date: string; marks: string; outOf: string; done: boolean }

const blank = (): Draft => ({ title: '', kind: 'assignment', date: '', marks: '', outOf: '', done: false })
const draftOf = (a: Assessment): Draft => ({ id: a.id, title: a.title, kind: a.kind, date: a.date, marks: a.marks === undefined ? '' : String(a.marks), outOf: a.outOf === undefined ? '' : String(a.outOf), done: !!a.done })
const num = (s: string) => (s.trim() === '' ? undefined : Number(s))

export function MarksPanel({ subjectId }: { subjectId: SubjectId }) {
  const data = useAppData()
  const confirm = useConfirm()
  const toast = useToast()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState('')
  const list = assessmentsFor(data.prefs.assessments, subjectId)
  const total = marksTotal(list)
  const today = todayKey()

  const open = (d: Draft) => { setError(''); setDraft(d) }
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => d && { ...d, [k]: v })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!draft) return
    const res = saveAssessment({ id: draft.id, subjectId, title: draft.title, kind: draft.kind, date: draft.date, marks: num(draft.marks), outOf: num(draft.outOf), done: draft.done })
    if (res.error) return setError(res.error)
    setDraft(null)
    toast(draft.id ? 'Saved' : 'Added')
  }

  const del = async (a: Assessment) => {
    if (!(await confirm({ title: `Delete ${a.title}?`, message: 'Its date and marks are removed from this subject.', confirmLabel: 'Delete', danger: true }))) return
    removeAssessment(a.id)
    toast('Deleted')
  }

  return (
    <section aria-labelledby="marks-h" className="card card-pad">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="marks-h" className="section-title">Marks and deadlines</h2>
          {total.outOf > 0 && <p className="mt-1 text-[13px] text-zinc-400">{total.got} of {total.outOf} marks so far ({Math.round((total.got / total.outOf) * 100)}%)</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {data.syllabi[subjectId]?.units.length ? <ButtonLink size="sm" to={`/rescue?subject=${encodeURIComponent(subjectId)}`}>Exam rescue plan</ButtonLink> : null}
          <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => open(blank())}>Add work</Button>
        </div>
      </div>

      {!list.length ? (
        <EmptyState compact icon={<ClipboardList size={20} />} title="Nothing added yet">
          Add assignments and tests with their dates. Unfinished ones show on the dashboard and its calendar, and marks add up here.
        </EmptyState>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-800">
          {list.map((a) => {
            const overdue = !a.done && a.date < today
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-accent-500" checked={!!a.done} aria-label={`Finished: ${a.title}`} onChange={(e) => saveAssessment({ ...a, done: e.target.checked })} />
                <div className="min-w-0 flex-1 basis-48">
                  <div className={`break-words text-[14px] ${a.done ? 'text-zinc-500' : 'text-zinc-100'}`}>{a.title}</div>
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-zinc-500">
                    <span>{KIND_LABEL[a.kind]}, {fmtDay(a.date)}</span>
                    {overdue && <Badge tone="amber">Overdue</Badge>}
                  </div>
                </div>
                <span className="num text-[13px] text-zinc-300">{a.marks !== undefined ? `${a.marks} / ${a.outOf}` : a.outOf !== undefined ? `out of ${a.outOf}` : ''}</span>
                <span className="flex">
                  <button type="button" className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100" aria-label={`Edit ${a.title}`} onClick={() => open(draftOf(a))}><Pencil size={14} /></button>
                  <button type="button" className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.07] hover:text-red-400" aria-label={`Delete ${a.title}`} onClick={() => del(a)}><Trash2 size={14} /></button>
                </span>
              </li>
            )
          })}
        </ul>
      )}

      <Dialog open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit work' : 'Add work'} size="sm">
        {draft && (
          <form noValidate onSubmit={submit} className="space-y-3">
            <Field label="Title"><input className="field" value={draft.title} maxLength={120} onChange={(e) => set('title', e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <Select value={draft.kind} onChange={(e) => set('kind', e.target.value as AssessmentKind)}>
                  {ASSESSMENT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                </Select>
              </Field>
              <Field label="Date"><input type="date" className="field" value={draft.date} onChange={(e) => set('date', e.target.value)} /></Field>
              <Field label="Out of"><input type="number" inputMode="decimal" min={1} max={1000} className="field" value={draft.outOf} onChange={(e) => set('outOf', e.target.value)} /></Field>
              <Field label="Marks received"><input type="number" inputMode="decimal" min={0} className="field" value={draft.marks} onChange={(e) => set('marks', e.target.value)} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-accent-500" checked={draft.done} onChange={(e) => set('done', e.target.checked)} />Finished</label>
            {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save</Button>
            </div>
          </form>
        )}
      </Dialog>
    </section>
  )
}
