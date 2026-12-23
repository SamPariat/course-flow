import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Check, FileUp, PencilLine, TriangleAlert } from 'lucide-react'
import { useAppData } from '../store/store'
import { subjectById } from '../data/subjects'
import { receivedById, receivedFor } from '../data/receivedSyllabi'
import { buildIndex, subjectStats, topicLabel } from '../lib/derive'
import { fmtDateTime, fmtDay } from '../lib/dates'
import { plural, sourceName } from '../lib/text'
import { removeSyllabus } from '../store/actions'
import { Button, ButtonLink } from '../components/ui/Button'
import { Badge, EmptyState, PageHeader, Tabs } from '../components/ui/Primitives'
import { SubjectWorkload } from '../components/syllabus/SubjectWorkload'
import { SyllabusEditor } from '../components/syllabus/SyllabusEditor'
import { useConfirm } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { MarksPanel } from '../components/assessments/MarksPanel'
import { NotFound } from './NotFound'

type Tab = 'syllabus' | 'marks' | 'source'

export function SubjectPage() {
  const { subjectId } = useParams()
  const [params, setParams] = useSearchParams()
  const data = useAppData()
  const confirm = useConfirm()
  const toast = useToast()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const s = subjectById(subjectId)
  const syl = s ? data.syllabi[s.id] : undefined
  const tab = (params.get('tab') as Tab) || 'syllabus'
  const setTab = (t: Tab) => setParams((p) => (t === 'syllabus' ? (p.delete('tab'), p) : (p.set('tab', t), p)), { replace: true })

  const flagged = useMemo(() => {
    const out: { where: string; flags: string[] }[] = []
    for (const u of syl?.units ?? []) {
      if (u.flags?.length) out.push({ where: u.label, flags: u.flags })
      for (const t of u.topics) {
        if (t.flags?.length) out.push({ where: `${u.label} / ${topicLabel(t)}`, flags: t.flags })
        for (const st of t.subtopics) if (st.flags?.length) out.push({ where: `${u.label} / ${t.title} / ${st.title}`, flags: st.flags })
      }
    }
    return out
  }, [syl])


  if (!s) return <NotFound />

  const st = subjectStats(data, s.id)
  const doc = receivedFor(s.id)[0]
  const idx = buildIndex(data.syllabi)
  const sourceDoc = receivedById(syl?.source?.docId)

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-1.5">
            <Link to="/subjects" className="hover:underline">
              Subjects
            </Link>
            <span aria-hidden>/</span>
            <span>{s.short}</span>
            {syl?.meta?.code && <Badge className="ml-1">{syl.meta.code}</Badge>}
          </span>
        }
        title={
          <span className="flex items-center gap-2">
            {s.name}
          </span>
        }
        description={
          syl
            ? `${plural(st.units, 'unit')}, ${plural(st.topics, 'topic')}`
            : 'Syllabus not uploaded yet.'
        }
        actions={
          syl && !editing ? (
            <>
              <Button
                icon={<PencilLine size={15} />}
                onClick={() => {
                  setTab('syllabus')
                  setEditing(true)
                }}
              >
                Edit syllabus
              </Button>
            </>
          ) : editing ? (
            <Button variant="primary" icon={<Check size={15} />} onClick={() => setEditing(false)}>
              Done editing
            </Button>
          ) : undefined
        }
      />

      <div className="mb-3">
        <Tabs
          value={tab}
          onChange={(t) => {
            setEditing(false)
            setTab(t)
          }}
          tabs={[
            { value: 'syllabus', label: 'Units and topics' },
            { value: 'marks', label: 'Marks and deadlines' },
            ...(syl ? [{ value: 'source' as const, label: 'Source' }] : []),
          ]}
        />
      </div>

      {tab === 'marks' && <MarksPanel subjectId={s.id} />}

      {tab === 'syllabus' && (
        <>
          {editing ? (
            <>
              <p className="mb-3 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-[12.5px] text-zinc-400">
                Edits change the syllabus used in the app. The text it was imported from stays unchanged under Source. Click a name to rename it.
              </p>
              <SyllabusEditor subjectId={s.id} syllabus={syl} />
            </>
          ) : syl ? (
            syl.units.length ? (
              <SubjectWorkload subjectId={s.id} syllabus={syl} focusUnit={params.get('unit') ?? undefined} />
            ) : (
              <EmptyState title="This syllabus has no units" action={<Button onClick={() => setEditing(true)}>Add units</Button>} />
            )
          ) : (
            <div className="card card-pad">
              <EmptyState
                icon={<FileUp size={20} />}
                title="Syllabus not uploaded yet"
                action={
                  <>
                    {doc && (
                      <ButtonLink variant="primary" to={`/subjects/${s.id}/import?doc=${doc.id}`}>
                        Review and import
                      </ButtonLink>
                    )}
                    <ButtonLink variant={doc ? 'secondary' : 'primary'} to={`/subjects/${s.id}/import${doc ? '?source=paste' : ''}`}>
                      Paste or upload a syllabus
                    </ButtonLink>
                    <Button variant="ghost" onClick={() => setEditing(true)}>
                      Enter units by hand
                    </Button>
                  </>
                }
              >
                <p>This subject has no units or topics until its syllabus is imported. Nothing is filled in from elsewhere.</p>
                {doc && (
                  <p className="mt-2">
                    You have already sent this subject’s syllabus ({doc.label.toLowerCase()}). Review exactly how it will be imported before adding it.
                  </p>
                )}
              </EmptyState>
            </div>
          )}
        </>
      )}

      {tab === 'source' && syl && (
        <div className="space-y-4">
          <section className="card card-pad">
            <h2 className="section-title">Where this syllabus came from</h2>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-zinc-500">Source</dt>
              <dd>{sourceName(syl.source?.label ?? 'Entered by hand')}</dd>
              {syl.source?.fileName && (
                <>
                  <dt className="text-zinc-500">File</dt>
                  <dd className="break-all">{syl.source.fileName}</dd>
                </>
              )}
              {sourceDoc && (
                <>
                  <dt className="text-zinc-500">Received</dt>
                  <dd>{fmtDay(sourceDoc.receivedOn)}</dd>
                </>
              )}
              {syl.source && (
                <>
                  <dt className="text-zinc-500">Imported</dt>
                  <dd>{fmtDateTime(syl.source.importedAt)}</dd>
                </>
              )}
              <dt className="text-zinc-500">Last changed</dt>
              <dd>
                {fmtDateTime(syl.updatedAt)}
                {syl.editedAfterImport && <span className="ml-2 text-amber-700 dark:text-amber-400">Edited after import, so it may differ from the text below.</span>}
              </dd>
            </dl>
            {sourceDoc && <p className="mt-3 text-[13px] text-zinc-500 dark:text-zinc-400">How it was structured: {sourceDoc.method}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink size="sm" to={`/subjects/${s.id}/import`}>
                Replace syllabus
              </ButtonLink>
              <Button
                size="sm"
                variant="ghost"
                className="text-red-600 dark:text-red-400"
                onClick={async () => {
                  if (
                    await confirm({
                      title: `Remove the ${s.short} syllabus?`,
                      message: 'Units and topics disappear from the app. Your notes, study material, questions and resources stay saved, and reappear if you import the same syllabus again.',
                      confirmLabel: 'Remove syllabus',
                      danger: true,
                    })
                  ) {
                    removeSyllabus(s.id)
                    setEditing(false)
                    toast('Syllabus removed')
                    navigate(`/subjects/${s.id}`, { replace: true })
                  }
                }}
              >
                Remove syllabus
              </Button>
            </div>
          </section>

          <section className="card card-pad">
            <h2 className="section-title flex items-center gap-2">
              <TriangleAlert size={16} className="text-amber-500" /> Flagged for checking ({flagged.length})
            </h2>
            {flagged.length ? (
              <ul className="mt-3 space-y-2 text-sm">
                {flagged.map((f, i) => (
                  <li key={i} className="rounded-md border border-amber-600/50 bg-amber-600/10 px-3 py-2">
                    <div className="font-medium">{f.where}</div>
                    {f.flags.map((x, j) => (
                      <div key={j} className="text-zinc-600 dark:text-zinc-300">
                        {x}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-zinc-500">Nothing was flagged.</p>
            )}
          </section>

          {syl.source?.rawText && (
            <section className="card card-pad">
              <h2 className="section-title">Text as received</h2>
              <p className="mt-1 text-[13px] text-zinc-500">Word for word, kept so every unit and topic can be traced back to it.</p>
              <pre className="mt-3 max-h-[32rem] overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-zinc-300">{syl.source.rawText}</pre>
            </section>
          )}
          <p className="text-[12px] text-zinc-400">{plural(idx.bySubject.get(s.id)?.length ?? 0, 'topic')} in the app.</p>
        </div>
      )}

    </div>
  )
}
