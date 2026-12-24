'use client';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';

/** What went wrong, said at once by a screen reader. Nothing while nothing has. */
export function ProblemNote({ code }: { readonly code: string | undefined }) {
  const words = useErrorWords();
  if (code === undefined) return null;
  return (
    <p role="alert" className="text-[12.5px] text-bad">
      {words.of(code)}
    </p>
  );
}
