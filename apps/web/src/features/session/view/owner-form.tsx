'use client';

import { useTranslations } from 'next-intl';
import type { ChangeEvent } from 'react';

import { Button } from '@/shared/ui/button';
import { PasswordField } from '@/shared/ui/password-field';
import { TextField } from '@/shared/ui/text-field';

import { useErrorWords } from '../viewmodel/use-error-words';
import { useOwnerSignIn } from '../viewmodel/use-owner-sign-in';

import { Failure } from './failure';
import { useRefocus } from './use-refocus';

/** The owner's way in with the setup code. */
export function OwnerForm() {
  const t = useTranslations('session.signIn');
  const words = useErrorWords();
  const { step, form, isDone, errorCode, retryAfter, refusals, isPasswordRefused } = useOwnerSignIn();
  const passwordRef = useRefocus(refusals);
  const inputs = [
    { name: 'code', label: t('ownerCode'), type: 'password', autoComplete: 'off', isWanted: true },
    { name: 'password', label: t('newPassword'), type: 'password', autoComplete: 'new-password', isWanted: false },
    { name: 'email', label: t('email'), type: 'email', autoComplete: 'username', isWanted: true },
    { name: 'displayName', label: t('name'), type: 'text', autoComplete: 'name', isWanted: false },
  ] as const;
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {/* Always there, so that what appears in it is read out. */}
      <p role="status" className="text-[12.5px] text-zinc-400 empty:hidden">
        {step === 'details' && t('ownerDetails')}
      </p>
      <p className="text-[12.5px] text-zinc-400">{t('ownerHint')}</p>
      {inputs.slice(0, step === 'code' ? 2 : 4).map(({ name, label, type, ...input }) => (
        <div key={name} ref={name === 'password' ? passwordRef : undefined}>
          <form.Field name={name}>
            {(field) => (
              <form.Subscribe selector={(state) => state.submissionAttempts}>
                {(attempt) => {
                  const shared = {
                    ...input,
                    label,
                    name: field.name,
                    attempt,
                    error: words.field(field.state.meta.errors),
                    value: field.state.value,
                    onChange: (event: ChangeEvent<HTMLInputElement>) => {
                      field.handleChange(event.target.value);
                    },
                  };
                  return name === 'password' ? <PasswordField {...shared} /> : <TextField {...shared} type={type} />;
                }}
              </form.Subscribe>
            )}
          </form.Field>
        </div>
      ))}
      {errorCode !== undefined && <Failure words={words.of(errorCode, retryAfter)} isQuiet={isPasswordRefused} />}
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
