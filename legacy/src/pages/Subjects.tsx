import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FileUp, Library, Plus } from 'lucide-react'
import type { SubjectView } from '../types/models'
import { useAppData } from '../store/store'
import { useSubjects } from '../data/subjects'
import { receivedFor } from '../data/receivedSyllabi'
import { createSubject, deleteSubject, moveSubject, subjectFootprint, updateSubject } from '../store/actions'
import { subjectStats } from '../lib/derive'
import { plural } from '../lib/text'
import { useSubjectNumbers } from '../courseplanner/useSubjectNumbers'
import { RowMenu } from '../components/ui/RowMenu'
import { Button } from '../components/ui/Button'
import { EmptyState, Field, PageHeader, ProgressBar } from '../components/ui/Primitives'
import { Dialog, useConfirm, useOnOpen } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { SectionTabs, SUBJECT_TABS } from '../components/layout/SectionTabs'

function SubjectDialog({ open, onClose, subject }: { open: boolean; onClose: () => void; subject?: SubjectView }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [short, setShort] = useState('')
  const [error, setError] = useState<string>()
  useOnOpen(open, () => {
    setName(subject?.name ?? '')
    setShort(subject?.short ?? '')
    setError(undefined)
  })
  const save = () => {
    if (!name.trim()) return setError('Enter the subject name.')
    if (!short.trim()) return setError('Enter a short code, e.g. DBMS.')
    if (subject) {
      updateSubject(subject.id, { name: name.trim(), short: short.trim() })
      toast('Subject saved')
    } else {
      createSubject(name, short)
      toast(`${short.trim()} added. Import or enter its syllabus next.`)
    }
    onClose()
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={subject ? 'Edit subject' : 'Add a subject'}
      size="sm"
      footer={
        <>
          {error && <p role="alert" className="mr-auto text-[12.5px] text-bad">{error}</p>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{subject ? 'Save' : 'Add subject'}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Name" htmlFor="sub-name">
          <input id="sub-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Database Management Systems" autoFocus />
        </Field>
        <Field label="Short code" htmlFor="sub-short">
          <input id="sub-short" className="field w-32" value={short} maxLength={10} onChange={(e) => setShort(e.target.value)} placeholder="DBMS" />
        </Field>
      </div>
    </Dialog>
  )
}

/** Subjects: add, rename, reorder and remove them; each shows its syllabus, topics done and lectures watched. */
export function Subjects() {
  const data = useAppData()
  const subjects = useSubjects()
  const numbersFor = useSubjectNumbers()
  const confirm = useConfirm()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [dlg, setDlg] = useState<{ open: boolean; subject?: SubjectView }>({ open: false })
  useEffect(() => {
    if (params.get('new') === '1') {
      setDlg({ open: true })
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const remove = async (s: SubjectView) => {
    const f = subjectFootprint(s.id)
    const ok = await confirm({
      title: `Delete ${s.name}?`,
      message: (
        <>
          This removes its syllabus ({plural(f.topics, 'topic')}), topic estimates, {plural(f.resources, 'resource')} and {plural(f.questions, 'question')}.
          {f.plans > 0 && ` It is taken out of ${plural(f.plans, 'study plan')}; work already done stays in their history.`} This cannot be undone.
        </>
      ),
      confirmLabel: 'Delete subject',
      danger: true,
    })
    if (ok) {
      deleteSubject(s.id)
      toast(`${s.short} deleted`)
    }
  }

  return (
    <div>
      <PageHeader
        title="Subjects"
        description="Open a subject for its next lecture, its units and its topics."
        actions={<Button variant="primary" icon={<Plus size={14} />} onClick={() => setDlg({ open: true })}>Add subject</Button>}
      />
      <SectionTabs label="Subjects" tabs={SUBJECT_TABS} />
      {subjects.length === 0 ? (
        <EmptyState icon={<Library size={22} />} title="No subjects yet" action={<Button variant="primary" onClick={() => setDlg({ open: true })}>Add a subject</Button>} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {subjects.map((s, i) => {
            const syl = data.syllabi[s.id]
            const doc = receivedFor(s.id)[0]
            const n = numbersFor?.(s.id)
            const st = subjectStats(data, s.id)
            // Lectures say how far you are where the subject has a course; ticked topics do where it has none.
            const byLectures = !!n?.lectures.total
            const pct = byLectures ? (n!.watched / n!.hours) * 100 : st.topics ? (st.completed / st.topics) * 100 : 0
            const left = byLectures ? Math.round(n!.hours - n!.watched) : 0
            return (
              <li key={s.id} className="card card-pad relative flex min-h-[176px] flex-col">
                <div className="flex items-start gap-2">
                  <h2 className="min-w-0 flex-1 font-[family-name:var(--font-display)] text-[21px] leading-snug">
                    {/* The link covers the card; the menu and the import link sit above it. */}
                    <Link to={`/subjects/${s.id}`} className="text-zinc-50 after:absolute after:inset-0 after:z-[1] after:rounded-xl after:content-[''] hover:underline">{s.name}</Link>
                  </h2>
                  <div className="relative z-10 -mt-1.5 -mr-2 has-[[aria-expanded=true]]:z-20">
                    <RowMenu label={`More for ${s.short}`} items={[
                      { label: 'Edit name', onSelect: () => setDlg({ open: true, subject: s }) },
                      { label: 'Move up', disabled: i === 0, onSelect: () => moveSubject(s.id, -1) },
                      { label: 'Move down', disabled: i === subjects.length - 1, onSelect: () => moveSubject(s.id, 1) },
                      { label: 'Delete', danger: true, onSelect: () => void remove(s) },
                    ]} />
                  </div>
                </div>
                {syl ? <p className="mt-1 text-[13px] text-zinc-400">{plural(st.units, 'unit')}, {plural(st.topics, 'topic')}</p> : (
                  <Link to={doc ? `/subjects/${s.id}/import?doc=${doc.id}` : `/subjects/${s.id}/import`} className="relative z-10 mt-1 inline-flex w-fit items-center gap-1 text-[13px] text-zinc-300 underline underline-offset-4">
                    <FileUp size={12} /> {doc ? 'Review and import' : 'Import syllabus'}
                  </Link>
                )}
                <div className="mt-auto pt-5">
                  <p className="num mb-2 text-[14px] text-zinc-200">{!n ? 'Counting…' : byLectures ? (left ? `${left} h of lectures left` : 'All lectures watched') : `${st.completed} of ${plural(st.topics, 'topic')} done`}</p>
                  <ProgressBar value={pct} label={`${s.name}: ${byLectures ? 'lectures watched' : 'topics done'}`} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <SubjectDialog open={dlg.open} subject={dlg.subject} onClose={() => setDlg({ open: false })} />
    </div>
  )
}
