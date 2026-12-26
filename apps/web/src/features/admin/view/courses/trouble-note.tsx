'use client';

import { useTranslations } from 'next-intl';

import type { Trouble } from '@/features/courses/viewmodel/use-careful-send';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { useFocusOn } from '@/shared/ui/use-focus-on';

interface TroubleNoteProps {
  readonly trouble: Trouble;
  /** For a refusal that other words on the page already explain. */
  readonly isSaid?: boolean;
}

/** Why a change did not happen, or may not have. It takes the focus, which a button that was waiting has lost. */
export function TroubleNote({ trouble, isSaid = false }: TroubleNoteProps) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const shown = isSaid && trouble?.how === 'refused' ? undefined : trouble;
  const ref = useFocusOn<HTMLDivElement>(shown === undefined ? undefined : `${shown.how} ${shown.code ?? ''}`);
  if (shown === undefined) return null;
  return (
    <div ref={ref} role="alert" tabIndex={-1} className="text-[12.5px] text-bad">
      {shown.how === 'earlier' ? <p>{t('earlier')}</p> : <p>{words.of(shown.code)}</p>}
      {shown.how === 'lost' && <p>{t('lost')}</p>}
      {shown.how === 'unchecked' && <p>{t('unchecked')}</p>}
    </div>
  );
}
