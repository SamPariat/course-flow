import { useRef, useState, type ReactNode } from 'react'
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import type { ID, TopicContent } from '../types/models'
import { useAppData } from '../store/store'
import { emptyContent, saveContent } from '../store/actions'
import { buildIndex, topicLabel, unitDisplay } from '../lib/derive'
import { uid } from '../lib/id'
import { isHttpUrl } from '../lib/text'
import { subjectById, listSubjects } from '../data/subjects'
import { Button, IconButton } from '../components/ui/Button'
import { Field, PageHeader, Select } from '../components/ui/Primitives'
import { MarkdownField } from '../components/ui/MarkdownField'
import { Tex } from '../components/ui/Markdown'
import { Dialog } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { NotFound } from './NotFound'

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(new Error('read failed'))
    r.readAsDataURL(file)
  })
}

/** Downscales an image so it fits comfortably in browser storage. */
async function imageToDataUrl(file: File): Promise<string> {
  const src = await readAsDataUrl(file)
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(new Error('not an image'))
    i.src = src
  })
  const encode = (max: number, type: string, q: number) => {
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * scale))
    c.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL(type, q)
  }
  let out = encode(1400, file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85)
  if (out.length > 700_000) out = encode(1200, 'image/jpeg', 0.8)
  if (out.length > 700_000) out = encode(900, 'image/jpeg', 0.72)
  return out
}

function Section({ title, hint, children, onAdd, addLabel }: { title: string; hint?: string; children: ReactNode; onAdd?: () => void; addLabel?: string }) {
  return (
    <section className="card card-pad">
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="section-title">{title}</h2>
          {hint && <p className="hint mt-0.5">{hint}</p>}
        </div>
        {onAdd && (
          <Button size="sm" icon={<Plus size={14} />} onClick={onAdd}>
            {addLabel ?? 'Add'}
          </Button>
        )}
      </div>
      {children}
    </section>
  )
}

function ItemTools({ i, n, onMove, onRemove, label }: { i: number; n: number; onMove: (d: -1 | 1) => void; onRemove: () => void; label: string }) {
  return (
    <div className="flex shrink-0 items-center">
      <IconButton size="sm" label={`Move ${label} up`} disabled={i === 0} onClick={() => onMove(-1)}>
        <ArrowUp size={14} />
      </IconButton>
      <IconButton size="sm" label={`Move ${label} down`} disabled={i === n - 1} onClick={() => onMove(1)}>
        <ArrowDown size={14} />
      </IconButton>
      <IconButton size="sm" label={`Remove ${label}`} onClick={onRemove}>
        <Trash2 size={14} />
      </IconButton>
    </div>
  )
}

function moved<T>(arr: T[], i: number, d: -1 | 1): T[] {
  const j = i + d
  if (j < 0 || j >= arr.length) return arr
  const next = [...arr]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

type ListKey = 'definitions' | 'equations' | 'diagrams' | 'examples' | 'solved'

export function TopicEdit() {
  const { topicId = '' } = useParams()
  const data = useAppData()
  const navigate = useNavigate()
  const toast = useToast()
  const idx = buildIndex(data.syllabi)
  const e = idx.byTopic.get(topicId)
  const [c, setC] = useState<TopicContent>(() => structuredClone(data.content[topicId] ?? emptyContent(topicId)))
  const [dirty, setDirty] = useState(false)
  const [imgError, setImgError] = useState<string>()
  const saving = useRef(false)
  const fileFor = useRef<ID | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving.current && currentLocation.pathname !== nextLocation.pathname)

  if (!e) return <NotFound what="topic" />

  const update = (patch: Partial<TopicContent>) => {
    setC((o) => ({ ...o, ...patch }))
    setDirty(true)
  }
  function updateItem<K extends ListKey>(key: K, id: ID, patch: Partial<TopicContent[K][number]>) {
    update({ [key]: (c[key] as { id: ID }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) } as Partial<TopicContent>)
  }
  function removeItem(key: ListKey, id: ID) {
    update({ [key]: (c[key] as { id: ID }[]).filter((x) => x.id !== id) } as Partial<TopicContent>)
  }
  function moveItem(key: ListKey, i: number, d: -1 | 1) {
    update({ [key]: moved(c[key] as { id: ID }[], i, d) } as Partial<TopicContent>)
  }

  const save = () => {
    const clean: TopicContent = {
      ...c,
      objectives: c.objectives.map((o) => o.trim()).filter(Boolean),
      notes: c.notes.trim() ? c.notes : '',
      definitions: c.definitions.filter((d) => d.term.trim() || d.definition.trim()),
      equations: c.equations.filter((x) => x.latex.trim()),
      diagrams: c.diagrams.filter((d) => d.caption.trim() || d.src || d.url?.trim()).map((d) => ({ ...d, url: d.url?.trim() && isHttpUrl(d.url.trim()) ? d.url.trim() : undefined })),
      examples: c.examples.filter((x) => x.body.trim()),
      solved: c.solved.filter((x) => x.problem.trim() || x.solution.trim()),
    }
    saving.current = true
    saveContent(clean)
    setDirty(false)
    toast('Study material saved')
    navigate(`/topics/${encodeURIComponent(topicId)}`)
  }

  const s = subjectById(e.subjectId)!
  const relatedOptions = listSubjects().map((sub) => ({ sub, entries: (idx.bySubject.get(sub.id) ?? []).filter((x) => x.topic.id !== topicId && !c.related.includes(x.topic.id)) })).filter((g) => g.entries.length)

  return (
    <div className="pb-24">
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-1.5">
            <Link to={`/subjects/${s.id}`} className="hover:underline">
              {s.short}
            </Link>
            <span aria-hidden>/</span>
            <span>{unitDisplay(e.unit)}</span>
          </span>
        }
        title={`Study material: ${topicLabel(e.topic)}`}
        description="Everything here is yours to write. Leave a section empty and it will not be shown."
      />

      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={async (ev) => {
          const f = ev.target.files?.[0]
          ev.target.value = ''
          const id = fileFor.current
          if (!f || !id) return
          setImgError(undefined)
          try {
            const src = await imageToDataUrl(f)
            updateItem('diagrams', id, { src })
          } catch {
            setImgError('That file could not be read as an image.')
          }
        }}
      />

      <div className="space-y-4">
        <Section title="Learning objectives" hint="What you should be able to do after studying this topic." onAdd={() => update({ objectives: [...c.objectives, ''] })} addLabel="Add objective">
          {c.objectives.length ? (
            <ul className="space-y-2">
              {c.objectives.map((o, i) => (
                <li key={i} className="flex items-center gap-2">
                  <input
                    className="field h-9 py-1"
                    aria-label={`Objective ${i + 1}`}
                    value={o}
                    autoFocus={!o && i === c.objectives.length - 1}
                    onChange={(ev) => update({ objectives: c.objectives.map((x, j) => (j === i ? ev.target.value : x)) })}
                  />
                  <ItemTools i={i} n={c.objectives.length} label="objective" onMove={(d) => update({ objectives: moved(c.objectives, i, d) })} onRemove={() => update({ objectives: c.objectives.filter((_, j) => j !== i) })} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">No objectives yet.</p>
          )}
        </Section>

        <Section title="Notes">
          <MarkdownField label="Notes" rows={12} value={c.notes} onChange={(v) => update({ notes: v })} />
        </Section>

        <Section title="Definitions" onAdd={() => update({ definitions: [...c.definitions, { id: uid('d-'), term: '', definition: '' }] })} addLabel="Add definition">
          {c.definitions.length ? (
            <ul className="space-y-3">
              {c.definitions.map((d, i) => (
                <li key={d.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <input className="field h-9 py-1 font-medium" placeholder="Term" aria-label="Term" value={d.term} onChange={(ev) => updateItem('definitions', d.id, { term: ev.target.value })} />
                    <ItemTools i={i} n={c.definitions.length} label="definition" onMove={(dir) => moveItem('definitions', i, dir)} onRemove={() => removeItem('definitions', d.id)} />
                  </div>
                  <textarea className="field mt-2" rows={2} placeholder="Definition" aria-label="Definition" value={d.definition} onChange={(ev) => updateItem('definitions', d.id, { definition: ev.target.value })} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">No definitions yet.</p>
          )}
        </Section>

        <Section title="Key equations" hint="LaTeX, e.g. \frac{a}{b}. The preview updates as you type." onAdd={() => update({ equations: [...c.equations, { id: uid('e-'), latex: '' }] })} addLabel="Add equation">
          {c.equations.length ? (
            <ul className="space-y-3">
              {c.equations.map((x, i) => (
                <li key={x.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <input className="field h-9 py-1 font-mono text-[13.5px]" placeholder="LaTeX" aria-label="Equation in LaTeX" value={x.latex} onChange={(ev) => updateItem('equations', x.id, { latex: ev.target.value })} />
                    <ItemTools i={i} n={c.equations.length} label="equation" onMove={(dir) => moveItem('equations', i, dir)} onRemove={() => removeItem('equations', x.id)} />
                  </div>
                  {x.latex.trim() && (
                    <div className="mt-2 overflow-x-auto rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                      <Tex latex={x.latex} display />
                    </div>
                  )}
                  <input className="field mt-2 h-9 py-1" placeholder="Caption (optional)" aria-label="Caption" value={x.caption ?? ''} onChange={(ev) => updateItem('equations', x.id, { caption: ev.target.value })} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">No equations yet.</p>
          )}
        </Section>

        <Section title="Diagrams" hint="Upload an image (it is resized and kept in this browser) or link to one." onAdd={() => update({ diagrams: [...c.diagrams, { id: uid('g-'), caption: '' }] })} addLabel="Add diagram">
          {imgError && <p className="mb-2 text-[13px] text-red-600">{imgError}</p>}
          {c.diagrams.length ? (
            <ul className="space-y-3">
              {c.diagrams.map((d, i) => (
                <li key={d.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <input className="field h-9 py-1" placeholder="Caption" aria-label="Caption" value={d.caption} onChange={(ev) => updateItem('diagrams', d.id, { caption: ev.target.value })} />
                    <ItemTools i={i} n={c.diagrams.length} label="diagram" onMove={(dir) => moveItem('diagrams', i, dir)} onRemove={() => removeItem('diagrams', d.id)} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-start gap-3">
                    {d.src ? (
                      <div className="relative">
                        <img src={d.src} alt={d.caption || 'Diagram'} className="h-28 rounded-md border border-zinc-200 bg-white object-contain dark:border-zinc-700" />
                        <button type="button" aria-label="Remove image" className="absolute -top-2 -right-2 rounded-full bg-zinc-800 p-0.5 text-white" onClick={() => updateItem('diagrams', d.id, { src: undefined })}>
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        icon={<ImagePlus size={14} />}
                        onClick={() => {
                          fileFor.current = d.id
                          fileInput.current?.click()
                        }}
                      >
                        Upload image
                      </Button>
                    )}
                    <input className="field h-9 min-w-56 flex-1 py-1" inputMode="url" placeholder="Link (optional), https://" aria-label="Link" value={d.url ?? ''} onChange={(ev) => updateItem('diagrams', d.id, { url: ev.target.value })} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">No diagrams yet.</p>
          )}
        </Section>

        <Section title="Examples" onAdd={() => update({ examples: [...c.examples, { id: uid('x-'), body: '' }] })} addLabel="Add example">
          {c.examples.length ? (
            <ul className="space-y-3">
              {c.examples.map((x, i) => (
                <li key={x.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="mb-2 flex items-center gap-2">
                    <input className="field h-9 py-1" placeholder={`Title (optional), shown as “Example ${i + 1}” if empty`} aria-label="Example title" value={x.title ?? ''} onChange={(ev) => updateItem('examples', x.id, { title: ev.target.value })} />
                    <ItemTools i={i} n={c.examples.length} label="example" onMove={(dir) => moveItem('examples', i, dir)} onRemove={() => removeItem('examples', x.id)} />
                  </div>
                  <MarkdownField label="Example" rows={5} value={x.body} onChange={(v) => updateItem('examples', x.id, { body: v })} hint="" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">No examples yet.</p>
          )}
        </Section>

        <Section title="Solved problems" hint="Solutions stay hidden on the topic page until you open them." onAdd={() => update({ solved: [...c.solved, { id: uid('p-'), problem: '', solution: '' }] })} addLabel="Add problem">
          {c.solved.length ? (
            <ul className="space-y-3">
              {c.solved.map((x, i) => (
                <li key={x.id} className="space-y-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-zinc-500">Problem {i + 1}</span>
                    <ItemTools i={i} n={c.solved.length} label="problem" onMove={(dir) => moveItem('solved', i, dir)} onRemove={() => removeItem('solved', x.id)} />
                  </div>
                  <MarkdownField label="Problem" rows={4} value={x.problem} onChange={(v) => updateItem('solved', x.id, { problem: v })} hint="" />
                  <MarkdownField label="Solution" rows={6} value={x.solution} onChange={(v) => updateItem('solved', x.id, { solution: v })} hint="" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">No solved problems yet.</p>
          )}
        </Section>

        <Section title="Related topics" hint="Link topics from your syllabi that connect to this one.">
          {c.related.length > 0 && (
            <ul className="mb-3 flex flex-wrap gap-2">
              {c.related.map((id) => {
                const r = idx.byTopic.get(id)
                return (
                  <li key={id} className="flex items-center gap-1 rounded-md bg-zinc-100 py-1 pr-1 pl-2 text-[13px] dark:bg-zinc-800">
                    {r ? topicLabel(r.topic) : 'Topic no longer in a syllabus'}
                    <IconButton size="sm" label="Remove related topic" onClick={() => update({ related: c.related.filter((x) => x !== id) })}>
                      <X size={13} />
                    </IconButton>
                  </li>
                )
              })}
            </ul>
          )}
          <Field label="Add a related topic" htmlFor="rel">
            <Select id="rel" value="" onChange={(ev) => ev.target.value && update({ related: [...c.related, ev.target.value] })}>
              <option value="">Choose a topic</option>
              {relatedOptions.map((g) => (
                <optgroup key={g.sub.id} label={g.sub.name}>
                  {g.entries.map((x) => (
                    <option key={x.topic.id} value={x.topic.id}>
                      {x.unit.label}: {topicLabel(x.topic)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        </Section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/90 backdrop-blur lg:left-64 dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-end gap-2 px-4 py-3 sm:px-6 lg:px-10">
          <span className="mr-auto text-[13px] text-zinc-500">{dirty ? 'Unsaved changes' : 'No changes'}</span>
          <Button onClick={() => navigate(`/topics/${encodeURIComponent(topicId)}`)}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={!dirty}>
            Save
          </Button>
        </div>
      </div>

      <Dialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        size="sm"
        title="Leave without saving?"
        footer={
          <>
            <Button onClick={() => blocker.reset?.()}>Keep editing</Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              Discard changes
            </Button>
          </>
        }
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-300">Your changes to this topic’s study material have not been saved.</p>
      </Dialog>
    </div>
  )
}
