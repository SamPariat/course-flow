'use client';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';

interface ProblemNoteProps {
  readonly code: string | undefined;
  readonly retryLabel?: string;
  onRetry?(): void;
}

/** What went wrong, said at once by a screen reader. Nothing while nothing has. */
export function ProblemNote({ code, retryLabel, onRetry }: Readonly<ProblemNoteProps>) {
  const words = useErrorWords();
  if (code === undefined) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-[13px] text-bad">
        {words.of(code)}
      </p>
      {onRetry !== undefined && retryLabel !== undefined && (
        <Button size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
