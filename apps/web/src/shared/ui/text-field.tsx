'use client';

import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { Field } from './field';
import { TextInput } from './text-input';

export interface TextFieldProps extends ComponentProps<'input'> {
  readonly label: string;
  readonly hint?: string;
  readonly error: string | undefined;
  /** The id of the words that say what is wrong, when they stand elsewhere. They are read with the field, not drawn. */
  readonly wrongId?: string | undefined;
  /** How often the form was sent, so a field still wrong gets the focus again. */
  readonly attempt?: number;
  /** Takes the focus when it appears: it is what changed. */
  readonly isWanted?: boolean;
  /** Drawn over the right end of the input, which has to keep that much room free. */
  readonly end?: ReactNode;
}

/** A labelled input that says what is wrong with it, and takes the focus when something is. */
export function TextField(props: Readonly<TextFieldProps>) {
  const { label, hint, error, wrongId, attempt, isWanted = false, end, ...input } = props;
  const errorId = useId();
  // What appears on a field that already has the focus is not read by itself. What the focus then moves to is, with its
  // description, so the region is quiet until the field has the focus, or it would be said twice.
  const [isFocused, setIsFocused] = useState(false);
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
      aria-invalid={error !== undefined || wrongId !== undefined}
      aria-describedby={error === undefined ? (wrongId ?? hintId) : errorId}
      onFocus={(event) => {
        setIsFocused(true);
        input.onFocus?.(event);
      }}
      onBlur={(event) => {
        setIsFocused(false);
        input.onBlur?.(event);
      }}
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
          <div aria-live={isFocused ? 'polite' : 'off'}>
            {error !== undefined && (
              <p id={errorId} className="mt-1 text-[12.5px] text-bad">
                {error}
              </p>
            )}
          </div>
        </>
      )}
    </Field>
  );
}
