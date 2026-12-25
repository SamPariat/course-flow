'use client';

import { useTranslations } from 'next-intl';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';

interface ListProblemProps {
  readonly code: string | undefined;
  onRetry(): void;
}

/** A list that could not be read, and the way to ask again. */
export function ListProblem(props: Readonly<ListProblemProps>) {
  const { code } = props;
  const t = useTranslations('courses');
  const words = useErrorWords();
  if (code === undefined) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-[12.5px] text-bad">
        {words.of(code)}
      </p>
      <Button
        size="sm"
        onClick={() => {
          props.onRetry();
        }}
      >
        {t('retry')}
      </Button>
    </div>
  );
}
