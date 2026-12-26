'use client';

import { type ComponentProps, useEffect, useId, useRef } from 'react';

import { Field } from './field';
import { TextArea } from './text-input';

interface TextAreaFieldProps extends ComponentProps<'textarea'> {
  readonly label: string;
  readonly hint?: string;
  readonly error: string | undefined;
  /** How often the form was sent, so a box still wrong gets the focus again. */
  readonly attempt?: number;
}

/** A labelled box for several lines that says what is wrong with it, and takes the focus when it is the first wrong. */
export function TextAreaField({ label, hint, error, attempt, ...area }: Readonly<TextAreaFieldProps>) {
  const errorId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (error === undefined) return;
    const first = ref.current?.form?.querySelector('[aria-invalid="true"]') ?? ref.current;
    if (first === ref.current) ref.current?.focus();
  }, [error, attempt]);
  return (
    <Field label={label} hint={hint}>
      {({ id, 'aria-describedby': hintId }) => (
        <>
          <TextArea
            {...area}
            ref={ref}
            id={id}
            aria-invalid={error !== undefined}
            aria-describedby={error === undefined ? hintId : errorId}
          />
          {error !== undefined && (
            <p id={errorId} className="mt-1 text-[12.5px] text-bad">
              {error}
            </p>
          )}
        </>
      )}
    </Field>
  );
}
