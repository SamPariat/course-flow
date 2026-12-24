'use client';

import { type ComponentProps, type ReactNode, useEffect, useId, useRef } from 'react';

import { Field } from './field';
import { TextInput } from './text-input';

export interface TextFieldProps extends ComponentProps<'input'> {
  readonly label: string;
  readonly hint?: string;
  readonly error: string | undefined;
  /** How often the form was sent, so a field still wrong gets the focus again. */
  readonly attempt?: number;
  /** Takes the focus when it appears: it is what changed. */
  readonly isWanted?: boolean;
  /** Drawn over the right end of the input, which has to keep that much room free. */
  readonly end?: ReactNode;
}

/** A labelled input that says what is wrong with it, and takes the focus when something is. */
export function TextField(props: Readonly<TextFieldProps>) {
  const { label, hint, error, attempt, isWanted = false, end, ...input } = props;
  const errorId = useId();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isWanted) ref.current?.focus();
  }, [isWanted]);
  useEffect(() => {
    if (error === undefined) return;
    // Of several that are wrong, the first: the others are read on the way down.
    const first = ref.current?.form?.querySelector('[aria-invalid="true"]') ?? ref.current;
    if (first === ref.current) ref.current?.focus();
  }, [error, attempt]);
  const control = (id: string, hintId: string | undefined) => (
    <TextInput
      {...input}
      ref={ref}
      id={id}
      aria-invalid={error !== undefined}
      aria-describedby={error === undefined ? hintId : errorId}
    />
  );
  return (
    <Field label={label} hint={hint}>
      {({ id, 'aria-describedby': hintId }) => (
        <>
          {end === undefined ? (
            control(id, hintId)
          ) : (
            <div className="relative">
              {control(id, hintId)}
              {end}
            </div>
          )}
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
