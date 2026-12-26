'use client';

import { useRef, useState } from 'react';

interface EditableTextProps {
  readonly value: string;
  readonly label: string;
  readonly placeholder?: string;
  readonly isRequired?: boolean;
  readonly maxLength: number;
  readonly className?: string;
  /** Finds the field again after the list around it changed. */
  readonly focusKey?: string | undefined;
  /**
   * Answers whether it was saved. Until then the field keeps what was typed. `isOutdated`: the value changed while this
   * was typed, by somebody else.
   */
  onCommit(value: string, isOutdated: boolean): Promise<boolean>;
}

/** A text input that saves on blur or Enter and goes back on Escape, or when left empty and required. */
export function EditableText({
  value,
  label,
  placeholder,
  isRequired = true,
  maxLength,
  className = '',
  focusKey,
  onCommit,
}: Readonly<EditableTextProps>) {
  const [typed, setTyped] = useState<string>();
  /** Sent and not known to be saved. */
  const sentRef = useRef<string>(undefined);
  const isLeftRef = useRef(false);
  /** What the field read when the typing began. */
  const startedRef = useRef(value);
  /** What was sent from here since: reading that back is nobody else's doing. */
  const ownRef = useRef<readonly string[]>([]);
  const [refused, setRefused] = useState<string>();
  const isRefused = refused !== undefined && typed === refused;

  const save = async (next: string) => {
    const known = [startedRef.current, ...ownRef.current];
    const isOutdated = known.every((text) => text.normalize() !== value.normalize());
    ownRef.current = [...ownRef.current, next];
    sentRef.current = next;
    setTyped(next);
    const isSaved = await onCommit(next, isOutdated);
    if (sentRef.current !== next) return;
    sentRef.current = undefined;
    if (!isSaved) {
      // What was typed stays, marked, and is sent again only once it is changed.
      setRefused(next);
      return;
    }
    // What was typed since stays.
    setTyped((now) => (now === next ? undefined : now));
  };

  const commit = () => {
    if (typed === undefined || isLeftRef.current) return;
    const next = typed.replaceAll(/\s+/g, ' ').trim();
    if (next === refused) return;
    if ((next === '' && isRequired) || next === (sentRef.current ?? value)) {
      setTyped(sentRef.current);
      return;
    }
    void save(next);
  };

  return (
    <input
      aria-label={label}
      title={label}
      value={typed ?? value}
      placeholder={placeholder}
      maxLength={maxLength}
      data-focus={focusKey}
      translate="no"
      aria-invalid={isRefused || undefined}
      onChange={(event) => {
        if (typed === undefined) ownRef.current = [];
        if (typed === undefined || typed === sentRef.current) startedRef.current = value;
        setTyped(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        // Saved where it is: leaving the field would drop the focus.
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) commit();
        if (event.key !== 'Escape') return;
        setTyped(sentRef.current);
        isLeftRef.current = true;
        event.currentTarget.blur();
        isLeftRef.current = false;
      }}
      className={`h-8 rounded-md border border-transparent bg-transparent px-2 text-sm text-zinc-900 hover:border-zinc-300 focus:border-accent-500 focus:bg-white focus:ring-2 focus:ring-accent-500/20 focus:outline-none aria-invalid:border-bad dark:text-zinc-100 dark:hover:border-zinc-700 dark:focus:bg-zinc-900 ${className}`}
    />
  );
}
