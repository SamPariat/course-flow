import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { CoursesPage } from '@/features/admin/view/courses/courses-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('courses');
  return { title: t('title') };
}

export default function Page() {
  return <CoursesPage />;
}
