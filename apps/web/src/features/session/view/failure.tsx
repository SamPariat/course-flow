'use client';

import { useFocusOn } from '@/shared/ui/use-focus-on';

interface FailureProps {
  readonly words: string;
  /** For when the focus belongs elsewhere, such as in the password to type again. It is still read out. */
  readonly isQuiet?: boolean;
}

/** What went wrong, in words. It takes the focus, which a button that was waiting has lost. */
export function Failure({ words, isQuiet = false }: FailureProps) {
  const ref = useFocusOn<HTMLParagraphElement>(isQuiet ? undefined : words);
  return (
    <p ref={ref} role="alert" tabIndex={-1} className="text-[12.5px] text-bad outline-none">
      {words}
    </p>
  );
}
