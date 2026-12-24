'use client';

import { useTranslations } from 'next-intl';

import { PageHeader } from '@/shared/ui/page-header';

import { useSession } from '../viewmodel/use-session';

import { AccountCard } from './account-card';

/** Drawn inside the private area, which has already seen to it that somebody is signed in. */
export function SettingsPage() {
  const t = useTranslations('session.settings');
  const { viewer } = useSession();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t('title')} />
      {viewer !== undefined && <AccountCard viewer={viewer} />}
    </div>
  );
}
