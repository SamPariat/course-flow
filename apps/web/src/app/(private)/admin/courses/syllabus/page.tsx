import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { SyllabusImportPage } from '@/features/syllabus/view/import-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('syllabus');
  return { title: t('import.crumb') };
}

export default function Page() {
  return (
    <Messages of={['syllabus', 'ui', 'errors', 'not-found']}>
      {/* The subject is in the query, which a page that is exported as a file only has in the browser. */}
      <Suspense>
        <SyllabusImportPage />
      </Suspense>
    </Messages>
  );
}
