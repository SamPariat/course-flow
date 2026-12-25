'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useAwake } from '../viewmodel/use-awake';
import { useGoOn } from '../viewmodel/use-go-on';

import { AccessFrame } from './access-frame';
import { DeviceCodeForm } from './device-code-form';
import { OwnerForm } from './owner-form';
import { PasswordSignInForm } from './password-sign-in-form';
import { Waking } from './waking';

const link = 'w-full text-center text-[12.5px] text-accent-400 hover:underline';

function Ways({ isRetried }: { readonly isRetried: boolean }) {
  const t = useTranslations('session.signIn');
  // Nothing until the person chooses: the page opens with the password form, and takes no focus.
  const [chosen, setChosen] = useState<'others' | 'owner' | 'password'>();
  const choose = (way: NonNullable<typeof chosen>) => () => {
    setChosen(way);
  };
  if (chosen === undefined || chosen === 'password') {
    return <PasswordSignInForm isWanted={isRetried || chosen === 'password'} onOtherWays={choose('others')} />;
  }
  if (chosen === 'owner') {
    return (
      <div className="space-y-3">
        <OwnerForm />
        <button type="button" className={link} onClick={choose('others')}>
          {t('back')}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <DeviceCodeForm />
      <p className="text-[12.5px] text-zinc-400">{t('newLink')}</p>
      <button type="button" className={link} onClick={choose('owner')}>
        {t('owner')}
      </button>
      <button type="button" className={link} onClick={choose('password')}>
        {t('withPassword')}
      </button>
    </div>
  );
}

export function SignInPage() {
  const t = useTranslations('session.signIn');
  const awake = useAwake();
  useGoOn(awake.isSignedIn);
  const content = () => {
    if (!awake.isAwake) return <Waking {...awake} />;
    if (awake.isSignedIn) {
      return (
        <p role="status" className="text-[13px] text-zinc-400">
          {t('signedIn')}
        </p>
      );
    }
    return <Ways isRetried={awake.isRetried} />;
  };
  return (
    <AccessFrame
      lead={t('lead')}
      below={<p className="mt-4 text-[12.5px] leading-relaxed text-zinc-500">{t('invitation')}</p>}
    >
      {content()}
    </AccessFrame>
  );
}
