'use client';

import { LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { unsavedWork } from '@/shared/ui/unsaved-work';

import { useDraftCheck } from '../viewmodel/use-draft-check';
import { useErrorWords } from '../viewmodel/use-error-words';
import type { Session } from '../viewmodel/use-session';
import { useSignOut } from '../viewmodel/use-sign-out';

import { AddDevice } from './add-device';
import { DeleteAccount } from './delete-account';
import { Failure } from './failure';
import { PasswordForm } from './password-form';
import { ProfileRows } from './profile-rows';
import { SettingRow } from './setting-row';

interface AccountCardProps {
  readonly viewer: NonNullable<Session['viewer']>;
}

/** Everything about the person's account. */
export function AccountCard({ viewer }: AccountCardProps) {
  const t = useTranslations('session.settings');
  // The profile menu asks the same question, so there is one set of words for it.
  const question = useTranslations('shell.signOut');
  const words = useErrorWords();
  const shouldGoOn = useConfirm();
  const hasDrafts = useDraftCheck();
  const isLost = () => unsavedWork.isAny || hasDrafts();
  const sign = useSignOut();
  // What ends every device code drops the one that is on screen, also when it only may have been done.
  const [endings, setEndings] = useState(0);
  const dropCode = () => {
    setEndings((count) => count + 1);
  };
  const signOutWords = () => {
    if (sign.errorCode === undefined) return;
    if (!sign.isEverywhereUnanswered) return words.of(sign.errorCode);
    return t(sign.errorCode === 'UNREACHABLE' ? 'everywhereLost' : 'everywhereFailed');
  };
  const signOutFailure = signOutWords();

  const ask = async (title: string, message: string, label: string, act: () => void) => {
    if (await shouldGoOn({ title, message, confirmLabel: label })) act();
  };

  return (
    <section id="account" aria-labelledby="account-title" className="card card-pad scroll-mt-20">
      <h2 id="account-title" className="section-title mb-1">
        {t('account')}
      </h2>
      <div className="divide-y divide-zinc-800">
        <SettingRow
          label={<span translate="no">{viewer.email}</span>}
          hint={t.rich('signedInAs', {
            name: viewer.displayName,
            who: (chunks) => <span translate="no">{chunks}</span>,
          })}
        >
          <Button
            size="sm"
            variant="ghost"
            icon={<LogOut size={14} />}
            disabled={sign.isPending}
            onClick={() => {
              const message = question(isLost() ? 'messageUnsaved' : 'message');
              void ask(question('title'), message, question('confirm'), sign.signOut);
            }}
          >
            {t('signOut')}
          </Button>
        </SettingRow>
        <PasswordForm email={viewer.email} onCodesEnded={dropCode} />
        <AddDevice key={endings} />
        <SettingRow label={t('everywhereLabel')} hint={t('everywhereHint')}>
          <Button
            size="sm"
            disabled={sign.isPending}
            onClick={() => {
              const message = t(isLost() ? 'everywhereUnsaved' : 'everywhereMessage');
              void ask(t('everywhereTitle'), message, t('everywhere'), () => {
                sign.signOutEverywhere(dropCode);
              });
            }}
          >
            {t('everywhere')}
          </Button>
        </SettingRow>
        {signOutFailure !== undefined && <Failure words={signOutFailure} />}
        <ProfileRows />
        <DeleteAccount onUnanswered={dropCode} />
      </div>
    </section>
  );
}
