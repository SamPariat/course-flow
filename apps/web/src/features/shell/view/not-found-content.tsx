'use client';

import { Compass } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { ButtonLink } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';

import { addresses } from '../viewmodel/use-navigation';

/** For an address that has no page, or one that this person may not open. */
export function NotFoundContent() {
  const t = useTranslations('not-found');
  return (
    <div className="py-10">
      <h1 className="sr-only">{t('title')}</h1>
      <EmptyState
        icon={<Compass size={20} />}
        title={t('title')}
        action={<ButtonLink href={addresses.home}>{t('back')}</ButtonLink>}
      >
        {t('body')}
      </EmptyState>
    </div>
  );
}
