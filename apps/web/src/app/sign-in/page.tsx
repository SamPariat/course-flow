import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SignInPage } from '@/features/session/view/sign-in-page';
import { Messages } from '@/shared/i18n/messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('session.signIn');
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default function Page() {
  return (
    <Messages of={['errors', 'session', 'ui']}>
      <SignInPage />
    </Messages>
  );
}
