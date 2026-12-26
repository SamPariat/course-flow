import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { CourseViewPage } from '@/features/admin/view/courses/course-view-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('courses');
  return { title: t('title') };
}

export default function Page() {
  return (
    // Which course and which tab are in the address, which only the browser knows: the site is plain files.
    <Suspense>
      <CourseViewPage />
    </Suspense>
  );
}
