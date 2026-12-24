import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { BeingBuilt } from '@/features/shell/view/being-built';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('shell');
  return { title: t('names.questions') };
}

export default function Page() {
  return <BeingBuilt />;
}
