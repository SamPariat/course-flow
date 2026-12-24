import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { FlagsPage } from '@/features/admin/view/flags-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin');
  return { title: t('flags') };
}

export default function Page() {
  return <FlagsPage />;
}
