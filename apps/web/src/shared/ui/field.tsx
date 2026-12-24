'use client';

import { type ReactNode, useId } from 'react';

interface ControlProps {
  readonly id: string;
  readonly 'aria-describedby': string | undefined;
}

interface FieldProps {
  readonly label: string;
  readonly hint?: ReactNode;
  /** Draws the input, select or textarea, spreading what ties it to the label and the hint. */
  children(control: ControlProps): ReactNode;
}

/** A labelled form field. */
export function Field(props: Readonly<FieldProps>) {
  const { label, hint } = props;
  const id = useId();
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  return (
    <div>
      {}
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {props.children({ id, 'aria-describedby': hintId })}
      {hintId !== undefined && (
        <p id={hintId} className="hint mt-1">
          {hint}
        </p>
      )}
    </div>
  );
}
