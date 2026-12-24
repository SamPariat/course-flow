import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { NotFoundPage } from '@/features/shell/view/not-found-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('not-found');
  return { title: t('pageTitle') };
}

export default function NotFound() {
  return (
    <Messages of={['not-found', 'shell', 'ui', 'errors']}>
      <NotFoundPage />
    </Messages>
  );
}
