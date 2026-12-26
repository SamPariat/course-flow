import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { ClassroomPage } from '@/features/classroom/view/classroom-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('shell');
  return { title: t('names.classroom') };
}

export default function Page() {
  return (
    <Messages of={['classroom', 'shell', 'ui', 'errors']}>
      {/* The open tab is in the query, which a page that is exported as a file only has in the browser. */}
      <Suspense>
        <ClassroomPage />
      </Suspense>
    </Messages>
  );
}
