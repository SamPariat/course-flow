import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ClipboardPaste, FileUp, Inbox, TriangleAlert } from 'lucide-react'
import type { SyllabusDraft, SyllabusSourceInfo } from '../types/models'
import { subjectById } from '../data/subjects'
import { receivedFor } from '../data/receivedSyllabi'
import { useAppData } from '../store/store'
import { importSyllabus } from '../store/actions'
import { detectMode, JSON_EXAMPLE, parseSyllabusJson, parseSyllabusText, type ParseMode } from '../lib/syllabusParser'
import { reconcileIds } from '../lib/reconcile'
import { fmtDay, nowIso } from '../lib/dates'
import { plural } from '../lib/text'
import { Button } from '../components/ui/Button'
import { Badge, Field, PageHeader, Select, Tabs } from '../components/ui/Primitives'
import { DraftPreview, draftCounts } from '../components/syllabus/DraftPreview'
import { useConfirm } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { NotFound } from './NotFound'

type Source = 'received' | 'paste'
type Mode = 'auto' | ParseMode | 'json'

export function SyllabusImport() {
  const { subjectId } = useParams()
  const [params] = useSearchParams()
  const s = subjectById(subjectId)
  const docs = s ? receivedFor(s.id) : []
  const data = useAppData()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const toast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)

  const [source, setSource] = useState<Source>(params.get('source') === 'paste' || !docs.length ? 'paste' : 'received')
  const [docId, setDocId] = useState(params.get('doc') ?? (docs.length === 1 ? docs[0].id : ''))
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string>()
  const [label, setLabel] = useState('')
  const [mode, setMode] = useState<Mode>('auto')
  const [fileError, setFileError] = useState<string>()
  const deferred = useDeferredValue(text)

  const parsed = useMemo<{ draft?: SyllabusDraft; error?: string; used?: Mode }>(() => {
    const t = deferred.trim()
    if (!t) return {}
    const m: Mode = mode === 'auto' ? (/^[[{]/.test(t) ? 'json' : detectMode(t)) : mode
    try {
      return { draft: m === 'json' ? parseSyllabusJson(t) : parseSyllabusText(deferred, m), used: m }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Could not read this text.', used: m }
    }
  }, [deferred, mode])

  if (!s) return <NotFound />
  const existing = data.syllabi[s.id]
  const doc = docs.find((d) => d.id === docId)

  const units = source === 'received' ? doc?.units : parsed.draft?.units
  const canImport = !!units?.length

  const doImport = async () => {
    if (!units?.length) return
    if (existing) {
      const ok = await confirm({
        title: `Replace the current ${s.short} syllabus?`,
        message: 'Units and topics that appear in both versions keep their progress, notes and study material. Items only in the current syllabus are removed from view.',
        confirmLabel: 'Replace',
        danger: true,
      })
      if (!ok) return
    }
    let info: SyllabusSourceInfo
    let meta: { code?: string } | undefined
    if (source === 'received' && doc) {
      info = { kind: 'received', label: doc.label, docId: doc.id, fileName: doc.fileName, importedAt: nowIso(), rawText: doc.rawText }
      meta = doc.meta?.code ? { code: doc.meta.code } : undefined
    } else {
      info = {
        kind: parsed.used === 'json' ? 'json' : fileName ? 'file' : 'paste',
        label: label.trim() || (fileName ? `Uploaded file ${fileName}` : 'Pasted syllabus text'),
        fileName,
        importedAt: nowIso(),
        rawText: text,
      }
    }
    importSyllabus(s.id, reconcileIds(existing?.units, units), info, meta)
    const c = draftCounts(units)
    toast(`Imported ${plural(c.units, 'unit')} and ${plural(c.topics, 'topic')}`)
    navigate(`/subjects/${s.id}`)
  }

  const readFile = (f: File) => {
    setFileError(undefined)
    if (!/\.(txt|md|markdown|json|csv)$/i.test(f.name) && !f.type.startsWith('text/')) {
      setFileError('Only text files (.txt, .md, .json) can be read here. For a PDF or an image, copy its text and paste it instead.')
      return
    }
    if (f.size > 2_000_000) {
      setFileError('This file is too large for a syllabus (over 2 MB).')
      return
    }
    const r = new FileReader()
    r.onload = () => {
      setText(String(r.result ?? ''))
      setFileName(f.name)
    }
    r.onerror = () => setFileError('The file could not be read.')
    r.readAsText(f)
  }

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-1.5">
            <Link to={`/subjects/${s.id}`} className="hover:underline">
              {s.name}
            </Link>
            <span aria-hidden>/</span> Import syllabus
          </span>
        }
        title={existing ? `Replace the ${s.short} syllabus` : `Import the ${s.short} syllabus`}
        description="Units, topics and subtopics are taken word for word from the document. Review everything below before importing; you can edit it afterwards."
      />

      {/* Add, check, save: the step you are on follows what is on screen. */}
      <ol aria-label="Steps to import" className="mb-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
        {['Add the syllabus', 'Check what will be imported', existing ? 'Replace the old one' : 'Import it'].map((step, i) => {
          const now = i === (canImport ? 1 : 0)
          return (
            <li key={step} aria-current={now ? 'step' : undefined} className={`flex items-center gap-2 ${now ? 'font-medium text-zinc-100' : 'text-zinc-500'}`}>
              <span className={`num flex h-6 w-6 items-center justify-center rounded-full border text-xs ${now ? 'border-accent-600 bg-accent-600 text-zinc-100' : 'border-zinc-700'}`}>{i + 1}</span>
              {step}
            </li>
          )
        })}
      </ol>

      <div className="mb-5">
        <Tabs
          value={source}
          onChange={setSource}
          tabs={[
            { value: 'received', label: 'Received documents', count: docs.length },
            { value: 'paste', label: 'Paste or upload text' },
          ]}
        />
      </div>

      {source === 'received' &&
        (docs.length ? (
          <div className="space-y-4">
            {docs.length > 1 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
                More than one document was received for this subject. Choose the one that is authoritative. Documents are never combined.
              </div>
            )}
            <fieldset className="space-y-2">
              <legend className="sr-only">Document</legend>
              {docs.map((d) => (
                <label key={d.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${docId === d.id ? 'border-accent-400 bg-accent-50/50 dark:border-accent-500/50 dark:bg-accent-500/5' : 'border-zinc-200 dark:border-zinc-800'}`}>
                  <input type="radio" name="doc" className="mt-1 h-4 w-4 accent-accent-600" checked={docId === d.id} onChange={() => setDocId(d.id)} />
                  <span className="min-w-0">
                    <span className="block font-medium">{d.label}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                      <Inbox size={13} /> Received {fmtDay(d.receivedOn)}
                      <Badge>{d.format === 'pdf' ? 'PDF' : d.format === 'image' ? 'Image' : 'Text'}</Badge>
                      {d.fileName && <span className="break-all">{d.fileName}</span>}
                      {d.meta?.code && <Badge>{d.meta.code}</Badge>}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            {doc && (
              <>
                <p className="max-w-[80ch] text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">How it was structured.</span> {doc.method}
                </p>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <section className="card card-pad">
                    <h2 className="section-title">Text as received</h2>
                    <pre tabIndex={0} className="mt-3 max-h-[36rem] overflow-auto rounded-lg bg-zinc-50 p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap dark:bg-zinc-900">{doc.rawText}</pre>
                  </section>
                  <section className="card card-pad">
                    <h2 className="section-title">What will be imported</h2>
                    <div tabIndex={0} role="region" aria-label="The syllabus as read" className="mt-2 max-h-[36rem] overflow-auto pr-1">
                      <DraftPreview units={doc.units} />
                    </div>
                  </section>
                </div>
                {doc.readings.length > 0 && (
                  <section className="card card-pad">
                    <h3 className="section-title">Suggested readings in this syllabus</h3>
                    <p className="hint mt-0.5">Listed for reference only. Add the ones you use in Learning Resources.</p>
                    <ol className="mt-3 list-decimal space-y-1 pl-10 text-[13px] text-zinc-600 dark:text-zinc-400">
                      {doc.readings.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ol>
                  </section>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-300 px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
            No syllabus document has been received for {s.name}. Paste or upload its text instead.
          </div>
        ))}

      {source === 'paste' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="card card-pad space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" icon={<FileUp size={14} />} onClick={() => fileInput.current?.click()}>
                Upload a text file
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept=".txt,.md,.markdown,.json,.csv,text/plain,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) readFile(f)
                  e.target.value = ''
                }}
              />
              {fileName && <Badge tone="blue">{fileName}</Badge>}
              <span className="text-[12px] text-zinc-500">or paste below</span>
            </div>
            {fileError && (
              <p className="flex items-start gap-1.5 text-[13px] text-red-600 dark:text-red-400">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {fileError}
              </p>
            )}
            <Field label="Syllabus text" htmlFor="syl-text" hint="Paste the course contents with their unit headings (for example “Unit 1”, “UNIT-II” or “Module 3”).">
              <textarea
                id="syl-text"
                className="field font-mono text-[13px] leading-relaxed"
                rows={16}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  if (!e.target.value) setFileName(undefined)
                }}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="How to read it" htmlFor="syl-mode">
                <Select id="syl-mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
                  <option value="auto">Detect automatically{parsed.used && mode === 'auto' ? ` (${parsed.used === 'lines' ? 'one item per line' : parsed.used === 'paragraph' ? 'paragraphs' : 'JSON'})` : ''}</option>
                  <option value="lines">One topic per line</option>
                  <option value="paragraph">Paragraphs (split at sentences and commas)</option>
                  <option value="json">Structured JSON</option>
                </Select>
              </Field>
              <Field label="Source name (optional)" htmlFor="syl-label">
                <input id="syl-label" className="field" placeholder={fileName ? `Uploaded file ${fileName}` : 'Pasted syllabus text'} value={label} onChange={(e) => setLabel(e.target.value)} />
              </Field>
            </div>
            <details className="text-[13px] text-zinc-500">
              <summary className="cursor-pointer font-medium text-zinc-700 dark:text-zinc-300">JSON format</summary>
              <pre tabIndex={0} className="mt-2 overflow-auto rounded-lg bg-zinc-50 p-3 font-mono text-[12px] dark:bg-zinc-900">{JSON_EXAMPLE}</pre>
            </details>
          </section>
          <section className="card card-pad">
            <h2 className="section-title">What will be imported</h2>
            <div tabIndex={0} role="region" aria-label="What will be imported" className="mt-2 max-h-[40rem] overflow-auto pr-1">
              {parsed.error ? (
                <p className="flex items-start gap-1.5 text-sm text-red-600 dark:text-red-400">
                  <TriangleAlert size={15} className="mt-0.5 shrink-0" /> {parsed.error}
                </p>
              ) : parsed.draft ? (
                <DraftPreview units={parsed.draft.units} skipped={parsed.draft.skipped} notes={parsed.draft.notes} />
              ) : (
                <p className="py-8 text-center text-sm text-zinc-500">
                  <ClipboardPaste className="mx-auto mb-2 text-zinc-400" size={20} />
                  The structure appears here as you paste.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-3 mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 bg-white/90 px-3 py-3 backdrop-blur sm:-mx-5 sm:px-5 lg:-mx-8 lg:px-8 dark:border-zinc-800 dark:bg-zinc-950/90">
        {units && (
          <span className="mr-auto text-[13px] text-zinc-500">
            {plural(units.length, 'unit')}, {plural(draftCounts(units).topics, 'topic')}
          </span>
        )}
        <Button onClick={() => navigate(`/subjects/${s.id}`)}>Cancel</Button>
        <Button variant="primary" onClick={doImport} disabled={!canImport}>
          {existing ? 'Replace syllabus' : 'Import syllabus'}
        </Button>
      </div>
    </div>
  )
}
