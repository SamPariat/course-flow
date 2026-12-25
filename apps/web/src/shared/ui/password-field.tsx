'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { TextField, type TextFieldProps } from './text-field';

type PasswordFieldProps = Readonly<Omit<TextFieldProps, 'type' | 'end'>>;

/** A password, hidden until its own button is pressed, and hidden again once it is sent or emptied. */
export function PasswordField({ className = '', onChange, ...field }: PasswordFieldProps) {
  const t = useTranslations('ui');
  const [isShown, setIsShown] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Where the cursor was, because a browser may lose it when the kind of input changes.
  const cursorRef = useRef<{ input: HTMLInputElement; start: number | null; end: number | null }>(null);

  // A page that empties the field, such as after sending it, hides it too.
  const isEmptied = field.value === '';
  const [wasEmptied, setWasEmptied] = useState(isEmptied);
  if (wasEmptied !== isEmptied) {
    setWasEmptied(isEmptied);
    if (isEmptied) setIsShown(false);
  }

  useEffect(() => {
    const form = buttonRef.current?.form;
    const hide = () => {
      setIsShown(false);
    };
    form?.addEventListener('submit', hide);
    return () => {
      form?.removeEventListener('submit', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const at = cursorRef.current;
    cursorRef.current = null;
    if (at !== null) at.input.setSelectionRange(at.start, at.end);
  }, [isShown]);

  const Icon = isShown ? EyeOff : Eye;
  return (
    <TextField
      {...field}
      type={isShown ? 'text' : 'password'}
      spellCheck={false}
      autoCapitalize="off"
      className={`pr-[max(2.25rem,32px)] max-md:pr-[max(3rem,48px)] ${className}`}
      onChange={(event) => {
        if (event.target.value === '') setIsShown(false);
        onChange?.(event);
      }}
      end={
        <button
          ref={buttonRef}
          type="button"
          disabled={field.disabled}
          // The field's name first, so that several are told apart and can be asked for by voice.
          aria-label={isShown ? t('hidePassword', { field: field.label }) : t('showPassword', { field: field.label })}
          className="absolute inset-y-0 right-0 flex w-8 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:text-zinc-100 focus-visible:-outline-offset-2 disabled:cursor-default disabled:opacity-60"
          // Pressing it with a pointer leaves the focus, and so the cursor, in the field.
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={(event) => {
            const input = event.currentTarget.previousElementSibling;
            if (input instanceof HTMLInputElement) {
              cursorRef.current = { input, start: input.selectionStart, end: input.selectionEnd };
            }
            setIsShown(!isShown);
          }}
        >
          <Icon size={15} aria-hidden />
        </button>
      }
    />
  );
}
