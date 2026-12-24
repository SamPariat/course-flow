import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SettingsPage } from '@/features/session/view/settings-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('session.settings');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default function Page() {
  return (
    <Messages of={['errors', 'session', 'shell', 'ui']}>
      <SettingsPage />
    </Messages>
  );
}
