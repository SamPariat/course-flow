import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AdminArea } from '@/features/admin/view/admin-area';
import { AdminOverview } from '@/features/admin/view/admin-overview';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin');
  return { title: t('title') };
}

export default function Page() {
  return (
    <AdminArea need="openAdmin">
      <AdminOverview />
    </AdminArea>
  );
}
