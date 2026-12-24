'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Badge } from '@/shared/ui/badge';

/** Says that nobody has checked an address, and what to do about it. */
export function UnconfirmedMark({ name }: { readonly name: string }) {
  const t = useTranslations('admin');
  const [isExplained, setIsExplained] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className="inline-flex cursor-pointer items-center rounded-full"
        aria-expanded={isExplained}
        aria-controls={isExplained ? id : undefined}
        aria-label={t('unconfirmedFor', { name })}
        onClick={() => {
          setIsExplained(!isExplained);
        }}
      >
        <Badge>{t('unconfirmed')}</Badge>
      </button>
      {isExplained && (
        <span id={id} className="hint block basis-full">
          {t('unconfirmedBody')}
        </span>
      )}
    </>
  );
}
