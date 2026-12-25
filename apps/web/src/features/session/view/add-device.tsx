'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/shared/ui/button';
import { useFocusOn } from '@/shared/ui/use-focus-on';

import { useDeviceLink } from '../viewmodel/use-device-link';
import { useErrorWords } from '../viewmodel/use-error-words';

import { Failure } from './failure';
import { QrCode } from './qr-code';
import { SettingRow } from './setting-row';

export function AddDevice() {
  const t = useTranslations('session.settings');
  const words = useErrorWords();
  const { create, isCreating, code, url, timeLeft, isExpired, errorCode } = useDeviceLink();
  const shown = useFocusOn<HTMLDivElement>(code);
  const idle = code === undefined ? t('showCode') : t('newCode');
  const announced = () => {
    if (code === undefined) return null;
    return isExpired ? t('codeExpired') : t('codeReady');
  };
  return (
    <div>
      <SettingRow label={t('deviceLabel')} hint={t('deviceHint')}>
        <Button size="sm" disabled={isCreating} onClick={create}>
          {isCreating ? t('making') : idle}
        </Button>
      </SettingRow>
      {errorCode !== undefined && <Failure words={words.of(errorCode)} />}
      {/* Stays when the code has expired, so the focus that was on it is not lost. */}
      {code !== undefined && url !== undefined && (
        <div ref={shown} tabIndex={-1} className="outline-none">
          {!isExpired && (
            <div className="flex flex-col items-start gap-4 pb-3 sm:flex-row sm:items-center">
              <QrCode value={url} label={t('qr')} />
              <div className="min-w-0 space-y-2">
                <p translate="no" className="num text-[30px] tracking-[0.15em] text-zinc-100">
                  {code}
                </p>
                <p className="num text-[13px] text-zinc-300">{t('timeLeft', { time: timeLeft })}</p>
                <p className="max-w-sm text-[13px] text-zinc-500">{t('howTo')}</p>
              </div>
            </div>
          )}
        </div>
      )}
      {/* Always there, so that what appears in it is read out. Not the time left, which changes every second. That the
          code has expired is also what is seen, so that it is there once. */}
      <p role="status" className={isExpired ? 'pb-3 text-[13px] text-zinc-400' : 'sr-only'}>
        {announced()}
      </p>
    </div>
  );
}
