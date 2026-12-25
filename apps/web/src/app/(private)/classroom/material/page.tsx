import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { MaterialPage } from '@/features/classroom/view/material-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('shell');
  return { title: t('names.classroom') };
}

export default function Page() {
  return (
    <Messages of={['classroom', 'ui', 'errors', 'not-found']}>
      <Suspense>
        <MaterialPage />
      </Suspense>
    </Messages>
  );
}
