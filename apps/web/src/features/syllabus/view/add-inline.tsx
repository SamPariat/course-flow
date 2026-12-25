'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/shared/ui/button';

interface AddField {
  readonly key: string;
  readonly placeholder: string;
  readonly maxLength: number;
  readonly isRequired?: boolean;
  readonly className?: string;
}

interface AddInlineProps {
  readonly label: string;
  readonly fields: readonly AddField[];
  readonly focusKey?: string;
  onAdd(values: Readonly<Record<string, string>>): void;
}

/** A button that opens into a short form, which stays open for the next one. */
export function AddInline({ label, fields, focusKey, onAdd }: Readonly<AddInlineProps>) {
  const t = useTranslations('syllabus');
  const [isOpen, setIsOpen] = useState(false);
  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  const firstRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  // To the first field when it opens, and back to the button when it closes.
  useEffect(() => {
    if (isOpen) firstRef.current?.focus();
    else if (wasOpenRef.current) buttonRef.current?.focus();
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  if (!isOpen)
    return (
      <Button
        ref={buttonRef}
        size="sm"
        variant="ghost"
        data-focus={focusKey}
        icon={<Plus size={14} />}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {label}
      </Button>
    );

  const written = (key: string) => (values[key] ?? '').replaceAll(/\s+/g, ' ').trim();
  const isComplete = fields.every((field) => field.isRequired !== true || written(field.key) !== '');
  const close = () => {
    setIsOpen(false);
  };
  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 p-2 dark:bg-zinc-950/50"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isComplete) return;
        onAdd(Object.fromEntries(fields.map((field) => [field.key, written(field.key)])));
        setValues({});
        firstRef.current?.focus();
      }}
    >
      {fields.map((field, index) => (
        <input
          key={field.key}
          ref={index === 0 ? firstRef : undefined}
          className={`field h-8 py-1 text-sm ${field.className ?? 'min-w-40 flex-1'}`}
          placeholder={field.placeholder}
          aria-label={field.placeholder}
          maxLength={field.maxLength}
          value={values[field.key] ?? ''}
          onChange={(event) => {
            const { value } = event.target;
            setValues((now) => ({ ...now, [field.key]: value }));
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
        />
      ))}
      <Button size="sm" variant="primary" type="submit" disabled={!isComplete}>
        {t('editor.add')}
      </Button>
      <Button size="sm" variant="ghost" onClick={close}>
        {t('editor.done')}
      </Button>
    </form>
  );
}
