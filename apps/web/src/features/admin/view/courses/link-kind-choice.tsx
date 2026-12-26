'use client';

import { useTranslations } from 'next-intl';

import type { Material } from '@/features/courses/viewmodel/use-material-list';
import { Field } from '@/shared/ui/field';
import { Select } from '@/shared/ui/select';

const LINKS = ['PDF', 'SLIDES', 'IMAGE', 'PAGE'] as const;

interface LinkKindChoiceProps {
  readonly field: {
    readonly state: { readonly value: Material['kind'] };
    handleChange(kind: Material['kind']): void;
  };
  readonly isDisabled: boolean;
}

/** What a link is named by: what is behind it. */
export function LinkKindChoice({ field, isDisabled }: LinkKindChoiceProps) {
  const t = useTranslations('courses');
  return (
    <Field label={t('editor.kind')}>
      {({ id }) => (
        <Select
          id={id}
          className="w-auto"
          disabled={isDisabled}
          isSizedToOptions
          value={field.state.value}
          options={LINKS.map((kind) => ({ value: kind, label: t(`material.kinds.${kind}`) }))}
          onChange={(next) => {
            const kind = LINKS.find((link) => link === next);
            if (kind !== undefined) field.handleChange(kind);
          }}
        />
      )}
    </Field>
  );
}
