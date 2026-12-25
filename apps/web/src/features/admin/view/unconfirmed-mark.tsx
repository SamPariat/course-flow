'use client';

import { useTranslations } from 'next-intl';

import { Badge } from '@/shared/ui/badge';
import { NotePopover } from '@/shared/ui/note-popover';

/** Says that nobody has checked an address, and what to do about it. */
export function UnconfirmedMark({ name }: { readonly name: string }) {
  const t = useTranslations('admin');
  return (
    <NotePopover label={t('unconfirmedFor', { name })} title={t('unconfirmed')} text={t('unconfirmedBody')}>
      <Badge>{t('unconfirmed')}</Badge>
    </NotePopover>
  );
}
