import { useId } from 'react'
import type { ID, SubjectId } from '../../types/models'
import { listSubjects } from '../../data/subjects'
import { useSlice } from '../../store/store'
import { topicLabel, unitDisplay } from '../../lib/derive'
import { Field, Select } from '../ui/Primitives'

export interface Location {
  subjectId?: SubjectId
  unitId?: ID
  topicId?: ID
}

/** Subject → unit → topic selects. Units and topics come only from imported syllabi. */
export function LocationFields({
  value,
  onChange,
  subjectRequired = true,
  anySubjectLabel,
  className = 'grid gap-3 sm:grid-cols-3',
}: {
  value: Location
  onChange: (v: Location) => void
  subjectRequired?: boolean
  /** When set, the subject select gets an empty option with this label. */
  anySubjectLabel?: string
  className?: string
}) {
  const syllabi = useSlice('syllabi')
  const id = useId()
  const syl = value.subjectId ? syllabi[value.subjectId] : undefined
  const units = syl?.units ?? []
  const unit = units.find((u) => u.id === value.unitId)
  const topicsByUnit = unit ? [unit] : units

  return (
    <div className={className}>
      <Field label={subjectRequired ? 'Subject' : 'Subject (optional)'} htmlFor={`${id}-s`}>
        <Select
          id={`${id}-s`}
          value={value.subjectId ?? ''}
          required={subjectRequired}
          onChange={(e) => onChange({ subjectId: (e.target.value || undefined) as SubjectId | undefined })}
        >
          {(anySubjectLabel || !value.subjectId) && <option value="">{anySubjectLabel ?? 'Choose a subject'}</option>}
          {listSubjects().map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Unit (optional)" htmlFor={`${id}-u`}>
        <Select
          id={`${id}-u`}
          value={value.unitId ?? ''}
          disabled={!units.length}
          onChange={(e) => onChange({ subjectId: value.subjectId, unitId: e.target.value || undefined })}
        >
          <option value="">{value.subjectId && !syl ? 'No syllabus imported' : 'Any unit'}</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {unitDisplay(u)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Topic (optional)" htmlFor={`${id}-t`}>
        <Select
          id={`${id}-t`}
          value={value.topicId ?? ''}
          disabled={!units.length}
          onChange={(e) => {
            const topicId = e.target.value || undefined
            const owner = units.find((u) => u.topics.some((t) => t.id === topicId))
            onChange({ subjectId: value.subjectId, unitId: topicId ? owner?.id : value.unitId, topicId })
          }}
        >
          <option value="">Any topic</option>
          {topicsByUnit.map((u) => (
            <optgroup key={u.id} label={unitDisplay(u)}>
              {u.topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {topicLabel(t)}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
    </div>
  )
}
