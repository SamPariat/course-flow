'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { Select } from '@/shared/ui/select';

/** A list cannot hold an empty value, and no subject has an id with a colon in it. */
const NEW = 'new:';

interface SubjectChoiceProps {
  /** A subject's id, or empty for a new one. */
  readonly value: string;
  readonly subjects: readonly { readonly id: string; readonly name: string; readonly short: string }[];
  readonly isNewOffered?: boolean;
  readonly error: string | undefined;
  readonly hint?: string;
  onChange(subjectId: string): void;
}

export function SubjectChoice(props: Readonly<SubjectChoiceProps>) {
  const { value, subjects, isNewOffered = false, error, hint } = props;
  const t = useTranslations('courses');
  const id = useId();
  const options = [
    ...(isNewOffered ? [{ value: NEW, label: t('form.newSubject') }] : []),
    ...subjects.map((subject) => ({ value: subject.id, label: `${subject.name} (${subject.short})` })),
  ];
  return (
    <div>
      <span aria-hidden className="label">
        {t('form.subject')}
      </span>
      <Select
        aria-label={t('form.subject')}
        aria-invalid={error !== undefined}
        aria-describedby={`${id}-words`}
        className="w-full sm:w-96"
        isContent
        value={value === '' && isNewOffered ? NEW : value}
        options={options}
        onChange={(next) => {
          props.onChange(next === NEW ? '' : next);
        }}
      />
      <div id={`${id}-words`}>
        {hint !== undefined && <p className="hint mt-1">{hint}</p>}
        {error !== undefined && (
          <p role="alert" className="mt-1 text-[12.5px] text-bad">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
