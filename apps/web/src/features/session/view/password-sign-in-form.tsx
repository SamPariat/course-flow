'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/shared/ui/button';
import { PasswordField } from '@/shared/ui/password-field';
import { TextField } from '@/shared/ui/text-field';

import { useErrorWords } from '../viewmodel/use-error-words';
import { usePasswordSignIn } from '../viewmodel/use-password-sign-in';

import { Failure } from './failure';
import { useRefocus } from './use-refocus';

interface PasswordSignInFormProps {
  /** Whether somebody came back to this form, or waited for it, so the focus belongs in it. Not when the page opens. */
  readonly isWanted: boolean;
  onOtherWays(): void;
}

/** The old app's first way in: an e-mail address and a password. */
export function PasswordSignInForm(props: Readonly<PasswordSignInFormProps>) {
  const t = useTranslations('session.signIn');
  const words = useErrorWords();
  const { form, isDone, errorCode, retryAfter, refusals, isPasswordRefused } = usePasswordSignIn();
  const passwordRef = useRefocus(refusals);
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="email">
        {(field) => (
          <form.Subscribe selector={(state) => state.submissionAttempts}>
            {(attempt) => (
              <TextField
                label={t('email')}
                name={field.name}
                type="email"
                autoComplete="email"
                isWanted={props.isWanted}
                attempt={attempt}
                error={words.field(field.state.meta.errors)}
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                }}
              />
            )}
          </form.Subscribe>
        )}
      </form.Field>
      <div ref={passwordRef}>
        <form.Field name="password">
          {(field) => (
            <form.Subscribe selector={(state) => state.submissionAttempts}>
              {(attempt) => (
                <PasswordField
                  label={t('password')}
                  name={field.name}
                  autoComplete="current-password"
                  attempt={attempt}
                  error={words.field(field.state.meta.errors)}
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                  }}
                />
              )}
            </form.Subscribe>
          )}
        </form.Field>
      </div>
      {errorCode !== undefined && (
        <Failure
          words={errorCode === 'WRONG_PASSWORD' ? t('refused') : words.of(errorCode, retryAfter)}
          isQuiet={isPasswordRefused}
        />
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button type="submit" variant="primary" className="w-full" disabled={isSubmitting || isDone}>
            {isSubmitting ? t('busy') : t('submit')}
          </Button>
        )}
      </form.Subscribe>
      <button
        type="button"
        className="w-full text-center text-[12.5px] text-accent-400 hover:underline"
        onClick={() => {
          props.onOtherWays();
        }}
      >
        {t('forgot')}
      </button>
    </form>
  );
}
