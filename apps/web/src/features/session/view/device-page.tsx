'use client';

import { useTranslations } from 'next-intl';

import { Button, ButtonLink } from '@/shared/ui/button';
import { useFocusOn } from '@/shared/ui/use-focus-on';

import { useAwake } from '../viewmodel/use-awake';
import { useErrorWords } from '../viewmodel/use-error-words';
import { useGoOn } from '../viewmodel/use-go-on';
import { usePageSecret } from '../viewmodel/use-page-secret';
import { useRedeemDeviceCode } from '../viewmodel/use-redeem-device-code';

import { AccessFrame } from './access-frame';
import { Failure } from './failure';
import { Waking } from './waking';

const DEAD = new Set(['LINK_UNKNOWN', 'LINK_USED', 'LINK_EXPIRED']);

function Redeem({ isSignedIn }: { readonly isSignedIn: boolean }) {
  const t = useTranslations('session.device');
  const words = useErrorWords();
  const { form, isRead, hasCode, isDone, errorCode, retryAfter } = useRedeemDeviceCode();
  useGoOn(isDone, '/dashboard');
  if (!isRead) return null;
  if (!hasCode) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-zinc-400">{t('noCode')}</p>
        <ButtonLink href="/sign-in" className="w-full">
          {t('toSignIn')}
        </ButtonLink>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <p className="text-[13px] text-zinc-400">{t('hint')}</p>
      {isSignedIn && !isDone && <p className="text-[13px] text-zinc-400">{t('signedInHere')}</p>}
      {errorCode !== undefined && <Failure words={DEAD.has(errorCode) ? t('dead') : words.of(errorCode, retryAfter)} />}
      {/* Always there, so that what appears in it is read out. */}
      <p role="status" className="text-[13px] text-zinc-400 empty:hidden">
        {isDone && t('done')}
      </p>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button type="submit" variant="primary" className="w-full" disabled={isSubmitting || isDone}>
            {isSubmitting ? t('busy') : t('submit')}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}

export function DevicePage() {
  const t = useTranslations('session.device');
  const awake = useAwake();
  // Taken out of the address bar at once, not only when the API has woken up.
  usePageSecret();
  // After "Try again" the focus goes on to what has arrived.
  const titleRef = useFocusOn<HTMLHeadingElement>(awake.isRetried && awake.isAwake ? 'arrived' : undefined);
  return (
    <AccessFrame lead={t('lead')}>
      <h2 ref={titleRef} tabIndex={-1} className="section-title mb-3 outline-none">
        {t('title')}
      </h2>
      {awake.isAwake ? <Redeem isSignedIn={awake.isSignedIn} /> : <Waking {...awake} />}
    </AccessFrame>
  );
}
