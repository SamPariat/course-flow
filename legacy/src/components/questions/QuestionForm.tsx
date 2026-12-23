import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { Difficulty, ID, Question, QuestionType } from '../../types/models'
import { saveQuestion } from '../../store/actions'
import { DIFF_LABEL, DIFFICULTIES, parseNumber, QUESTION_TYPES, TYPE_LABEL, UNRATED, UNRATED_LABEL } from '../../lib/questions'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Button, IconButton } from '../ui/Button'
import { Field, Segmented, Select } from '../ui/Primitives'
import { MarkdownField } from '../ui/MarkdownField'
import { LocationFields } from '../common/LocationFields'
import { useToast } from '../ui/Toast'

type Draft = Partial<Question> & { pyq?: boolean }

export function QuestionFormDialog({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: Partial<Question>; onSaved?: (id: ID) => void }) {
  const toast = useToast()
  const [d, setD] = useState<Draft>({})
  const [tried, setTried] = useState(false)

  useOnOpen(open, () => {
    setTried(false)
    setD({
      type: 'conceptual',
      difficulty: initial?.id ? undefined : 'moderate',
      options: initial?.type === 'mcq' ? undefined : ['', '', '', ''],
      tolerancePct: 1,
      ...initial,
      pyq: !!initial?.previousYear,
    })
  })

  const set = (p: Draft) => setD((o) => ({ ...o, ...p }))
  const options = d.options ?? ['', '', '', '']
  const filled = options.map((o) => o.trim()).filter(Boolean)
  const errors: string[] = []
  if (!d.subjectId) errors.push('Choose a subject.')
  if (!d.statement?.trim()) errors.push('Write the question.')
  if (d.type === 'mcq') {
    if (filled.length < 2) errors.push('Give at least two options.')
    if (d.correctOption === undefined || !options[d.correctOption]?.trim()) errors.push('Mark the correct option.')
  }
  if (d.type === 'numerical' && d.answer?.trim() && !Number.isFinite(parseNumber(d.answer))) errors.push('The answer must be a number.')

  const save = () => {
    setTried(true)
    if (errors.length) return
    // Keep only filled options and move the correct index with them.
    let correct = d.correctOption
    const opts: string[] = []
    options.forEach((o, i) => {
      if (o.trim()) opts.push(o.trim())
      else if (correct !== undefined && i < correct) correct--
    })
    const id = saveQuestion({
      id: d.id,
      subjectId: d.subjectId!,
      unitId: d.unitId,
      topicId: d.topicId,
      type: d.type as QuestionType,
      difficulty: d.difficulty,
      marks: d.marks,
      statement: d.statement!.trim(),
      options: d.type === 'mcq' ? opts : undefined,
      correctOption: d.type === 'mcq' ? correct : undefined,
      answer: d.answer?.trim() || undefined,
      tolerancePct: d.type === 'numerical' ? d.tolerancePct : undefined,
      answerUnit: d.type === 'numerical' ? d.answerUnit?.trim() || undefined : undefined,
      solution: d.solution?.trim() || undefined,
      source: d.source?.trim() || undefined,
      previousYear: d.pyq ? { year: d.previousYear?.year?.trim() || undefined, exam: d.previousYear?.exam?.trim() || undefined } : undefined,
    })
    toast(d.id ? 'Question updated' : 'Question added')
    onSaved?.(id)
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={d.id ? 'Edit question' : 'Add question'}
      description="Questions are yours: from class, a textbook exercise, a past paper or your own. Add the source so you can trace it later."
      footer={
        <>
          {tried && errors.length > 0 && <p className="mr-auto text-[13px] text-red-600 dark:text-red-400">{errors[0]}</p>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            {d.id ? 'Save changes' : 'Add question'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <LocationFields value={{ subjectId: d.subjectId, unitId: d.unitId, topicId: d.topicId }} onChange={(v) => set({ subjectId: v.subjectId, unitId: v.unitId, topicId: v.topicId })} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_7rem]">
          <Field label="Type" htmlFor="q-type">
            <Select id="q-type" value={d.type} onChange={(e) => set({ type: e.target.value as QuestionType })}>
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <span className="label">Difficulty</span>
            <Segmented
              label="Difficulty"
              value={d.difficulty ?? UNRATED}
              onChange={(v) => set({ difficulty: v === UNRATED ? undefined : (v as Difficulty) })}
              options={[...DIFFICULTIES.map((x) => ({ value: x as string, label: DIFF_LABEL[x] })), { value: UNRATED, label: UNRATED_LABEL }]}
            />
          </div>
          <Field label="Marks" htmlFor="q-marks">
            <input
              id="q-marks"
              className="field"
              type="number"
              min={0}
              step="0.5"
              value={d.marks ?? ''}
              onChange={(e) => set({ marks: e.target.value === '' ? undefined : Number(e.target.value) })}
            />
          </Field>
        </div>

        <MarkdownField label="Question" required rows={4} value={d.statement ?? ''} onChange={(v) => set({ statement: v })} />

        {d.type === 'mcq' && (
          <fieldset>
            <legend className="label">Options (select the correct one)</legend>
            <div className="space-y-2">
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="q-correct"
                    className="h-4 w-4 accent-accent-600"
                    checked={d.correctOption === i}
                    onChange={() => set({ correctOption: i })}
                    aria-label={`Option ${String.fromCharCode(65 + i)} is correct`}
                  />
                  <span className="w-5 text-sm font-medium text-zinc-500">{String.fromCharCode(65 + i)}</span>
                  <input
                    className="field h-9 py-1"
                    value={o}
                    aria-label={`Option ${String.fromCharCode(65 + i)}`}
                    onChange={(e) => set({ options: options.map((x, j) => (j === i ? e.target.value : x)) })}
                  />
                  <IconButton
                    size="sm"
                    label="Remove option"
                    disabled={options.length <= 2}
                    onClick={() => {
                      const c = d.correctOption
                      set({ options: options.filter((_, j) => j !== i), correctOption: c === undefined || c === i ? undefined : c > i ? c - 1 : c })
                    }}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              ))}
            </div>
            {options.length < 8 && (
              <Button size="sm" variant="ghost" className="mt-2" icon={<Plus size={14} />} onClick={() => set({ options: [...options, ''] })}>
                Add option
              </Button>
            )}
          </fieldset>
        )}

        {d.type === 'numerical' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Correct answer" htmlFor="q-num" hint="A number, e.g. 12.5 or 3e-4.">
              <input id="q-num" className="field" inputMode="decimal" value={d.answer ?? ''} onChange={(e) => set({ answer: e.target.value })} />
            </Field>
            <Field label="Unit (optional)" htmlFor="q-unit">
              <input id="q-unit" className="field" value={d.answerUnit ?? ''} onChange={(e) => set({ answerUnit: e.target.value })} />
            </Field>
            <Field label="Accept within ± %" htmlFor="q-tol">
              <input
                id="q-tol"
                className="field"
                type="number"
                min={0}
                step="0.1"
                value={d.tolerancePct ?? ''}
                onChange={(e) => set({ tolerancePct: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </Field>
          </div>
        )}

        {d.type !== 'mcq' && d.type !== 'numerical' && (
          <MarkdownField label="Model answer (optional)" rows={4} value={d.answer ?? ''} onChange={(v) => set({ answer: v })} hint="Shown after you answer, so you can mark yourself." />
        )}

        <MarkdownField label="Solution or explanation (optional)" rows={4} value={d.solution ?? ''} onChange={(v) => set({ solution: v })} hint="Hidden until you submit or reveal it." />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Source (optional)" htmlFor="q-src" hint="Where the question comes from.">
            <input id="q-src" className="field" value={d.source ?? ''} onChange={(e) => set({ source: e.target.value })} />
          </Field>
          <div>
            <label className="mt-7 flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-accent-600" checked={!!d.pyq} onChange={(e) => set({ pyq: e.target.checked })} />
              Previous year question
            </label>
          </div>
        </div>
        {d.pyq && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Year" htmlFor="q-year">
              <input id="q-year" className="field" value={d.previousYear?.year ?? ''} onChange={(e) => set({ previousYear: { ...d.previousYear, year: e.target.value } })} />
            </Field>
            <Field label="Exam or paper" htmlFor="q-exam">
              <input id="q-exam" className="field" value={d.previousYear?.exam ?? ''} onChange={(e) => set({ previousYear: { ...d.previousYear, exam: e.target.value } })} />
            </Field>
          </div>
        )}
      </div>
    </Dialog>
  )
}
