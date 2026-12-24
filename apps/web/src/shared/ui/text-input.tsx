import type { ComponentProps } from 'react';

/** A line of text. Name it with `Field` or `aria-label`. */
export function TextInput({ className = '', ...rest }: Readonly<ComponentProps<'input'>>) {
  return <input className={`field ${className}`} {...rest} />;
}

/** Several lines of text. */
export function TextArea({ className = '', ...rest }: Readonly<ComponentProps<'textarea'>>) {
  return <textarea className={`field ${className}`} {...rest} />;
}
