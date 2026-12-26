'use client';

import type { ComponentProps } from 'react';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { TextField } from '@/shared/ui/text-field';

interface BoundField {
  readonly name: string;
  readonly state: { readonly value: string; readonly meta: { readonly errors: readonly unknown[] } };
  handleChange(value: string): void;
}

interface FormTextProps extends Omit<ComponentProps<'input'>, 'name' | 'onChange' | 'value'> {
  readonly field: BoundField;
  readonly label: string;
  readonly hint?: string;
  readonly attempt: number;
}

/** A text field of a form. */
export function FormText({ field, ...rest }: Readonly<FormTextProps>) {
  const words = useErrorWords();
  return (
    <TextField
      {...rest}
      error={words.field(field.state.meta.errors)}
      name={field.name}
      autoComplete="off"
      value={field.state.value}
      onChange={(event) => {
        field.handleChange(event.target.value);
      }}
    />
  );
}
