'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { ScreenFrame } from '@/shared/ui/page-frame';

import { usePrivateArea } from '../viewmodel/use-private-area';

import { AppShell } from './app-shell';

/** Nothing private is drawn until the person is known to be signed in. */
export function PrivateArea({ children }: { readonly children: ReactNode }) {
  const t = useTranslations('shell');
  const words = useErrorWords();
  const { status, personKey, retry, signOut, isSigningOut, signOutErrorCode } = usePrivateArea();

  if (status === 'signed-in') return <AppShell key={personKey}>{children}</AppShell>;
  if (status === 'unreachable') {
    return (
      <ScreenFrame title={t('failed.title')}>
        <p role="alert" className="text-[13px] text-zinc-400">
          {words.of('UNREACHABLE')}
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="primary" onClick={retry}>
            {t('failed.retry')}
          </Button>
          <Button variant="ghost" disabled={isSigningOut} onClick={signOut}>
            {t('failed.signOut')}
          </Button>
        </div>
        {signOutErrorCode !== undefined && (
          <p role="alert" className="mt-3 text-[13px] text-bad">
            {words.of(signOutErrorCode)}
          </p>
        )}
      </ScreenFrame>
    );
  }
  return (
    <ScreenFrame title={t('loading.title')}>
      <p className="text-[13px] text-zinc-500">{t('loading.body')}</p>
    </ScreenFrame>
  );
}
