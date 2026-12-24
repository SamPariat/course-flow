'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/shared/ui/button';
import { TextField } from '@/shared/ui/text-field';

import { useErrorWords } from '../viewmodel/use-error-words';
import { useRedeemDeviceCode } from '../viewmodel/use-redeem-device-code';

import { Failure } from './failure';

/** The way in with a code from a device that is signed in. */
export function DeviceCodeForm() {
  const t = useTranslations('session.signIn');
  const words = useErrorWords();
  const { form, isDone, errorCode, retryAfter } = useRedeemDeviceCode();
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <h2 className="section-title">{t('deviceTitle')}</h2>
      <form.Field name="code">
        {(field) => (
          <form.Subscribe selector={(state) => state.submissionAttempts}>
            {(attempt) => (
              <TextField
                label={t('code')}
                hint={t('deviceHint')}
                error={words.field(field.state.meta.errors)}
                attempt={attempt}
                isWanted
                name={field.name}
                value={field.state.value}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                translate="no"
                onChange={(event) => {
                  field.handleChange(event.target.value);
                }}
              />
            )}
          </form.Subscribe>
        )}
      </form.Field>
      {errorCode !== undefined && <Failure words={words.of(errorCode, retryAfter)} />}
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
