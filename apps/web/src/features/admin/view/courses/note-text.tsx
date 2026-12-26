'use client';

import { useTranslations } from 'next-intl';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Markdown } from '@/shared/ui/markdown/markdown';
import { TextAreaField } from '@/shared/ui/text-area-field';

interface NoteTextProps {
  readonly field: {
    readonly state: { readonly value: string; readonly meta: { readonly errors: readonly unknown[] } };
    handleChange(value: string): void;
  };
  readonly view: 'preview' | 'write';
  readonly attempt: number;
  readonly isReadOnly: boolean;
}

/** The text of a note: the box it is written in, or what students will see. */
export function NoteText({ field, view, attempt, isReadOnly }: NoteTextProps) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const { value, meta } = field.state;
  if (view === 'preview') {
    return value.trim() === '' ? <p className="hint">{t('editor.nothing')}</p> : <Markdown text={value} />;
  }
  return (
    <TextAreaField
      label={t('editor.text')}
      hint={t('editor.textHint')}
      error={words.field(meta.errors)}
      attempt={attempt}
      rows={14}
      readOnly={isReadOnly}
      translate="no"
      className="font-mono"
      value={value}
      onChange={(event) => {
        field.handleChange(event.target.value);
      }}
    />
  );
}
