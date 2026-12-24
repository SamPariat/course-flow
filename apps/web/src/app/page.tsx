import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { publicPageMetadata } from '@/features/seo/view/page-metadata';
import { WelcomeData } from '@/features/seo/view/welcome-data';
import { WelcomePage } from '@/features/welcome/view/welcome-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const [t, metadata] = await Promise.all([getTranslations('welcome'), publicPageMetadata('/')]);
  const title = t('title');
  return {
    ...metadata,
    title: { absolute: title },
    openGraph: { ...metadata.openGraph, title },
    twitter: { ...metadata.twitter, title },
  };
}

export default function HomePage() {
  return (
    <Messages of={['welcome']}>
      <WelcomePage />
      <WelcomeData />
    </Messages>
  );
}
