import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PeoplePage } from '@/features/admin/view/people-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin');
  return { title: t('people') };
}

export default function Page() {
  return <PeoplePage />;
}
