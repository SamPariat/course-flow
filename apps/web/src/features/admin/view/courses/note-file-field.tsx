'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

interface NoteFileFieldProps {
  readonly problem: 'binary' | 'empty' | 'long' | 'type' | 'unreadable' | undefined;
  readonly isDisabled: boolean;
  onChoose(file: File): Promise<void>;
}

/** A note's text can be read from a file on this device, which is never sent. */
export function NoteFileField(props: Readonly<NoteFileFieldProps>) {
  const { problem } = props;
  const t = useTranslations('courses');
  const id = useId();
  return (
    <div>
      <label className="label" htmlFor={id}>
        {t('editor.file')}
      </label>
      <input
        id={id}
        type="file"
        disabled={props.isDisabled}
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        className="block max-w-full text-[13px] text-zinc-300"
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          // So that choosing the same file again is heard of.
          input.value = '';
          if (file !== undefined) void props.onChoose(file);
        }}
      />
      {problem !== undefined && (
        <p role="alert" className="mt-1 text-[12.5px] text-bad">
          {t(`editor.fileProblems.${problem}`)}
        </p>
      )}
    </div>
  );
}
