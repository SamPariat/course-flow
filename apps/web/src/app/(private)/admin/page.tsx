import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AdminHome } from '@/features/admin/view/admin-home';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin');
  return { title: t('title') };
}

export default function Page() {
  return <AdminHome />;
}
