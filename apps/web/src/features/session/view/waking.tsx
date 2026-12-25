'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';
import { useFocusOn } from '@/shared/ui/use-focus-on';

import { useErrorWords } from '../viewmodel/use-error-words';

import { Failure } from './failure';

const STAGES = ['start', 'soon', 'still', 'last'] as const;

interface WakingProps {
  readonly stage: number;
  readonly isUnreachable: boolean;
  readonly isRetried: boolean;
  retry(): void;
}

/** While the free API starts: words that change as time passes, so a long wait does not look like a broken page. */
export function Waking(props: Readonly<WakingProps>) {
  const { stage, isUnreachable, isRetried } = props;
  const t = useTranslations('session.waking');
  const words = useErrorWords();
  const statusRef = useFocusOn<HTMLParagraphElement>(isRetried && !isUnreachable ? 'retried' : undefined);
  if (isUnreachable) {
    return (
      <div className="space-y-3">
        <Failure words={words.of('UNREACHABLE')} />
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            props.retry();
          }}
        >
          {t('again')}
        </Button>
      </div>
    );
  }
  return (
    <>
      {/* The page is exported as a file: without scripts nothing on it would ever change, so it says so instead. */}
      <noscript>
        <p className="text-[13px] text-zinc-400">{t('noScript')}</p>
      </noscript>
      <div className="flex items-center gap-2 text-[13px] text-zinc-400 noscript:hidden">
        <span aria-hidden="true">
          <Spinner />
        </span>
        <p ref={statusRef} role="status" tabIndex={-1} className="outline-none">
          {t(STAGES[stage] ?? 'last')}
        </p>
      </div>
    </>
  );
}
