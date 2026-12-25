'use client';

import { useSelector } from '@tanstack/react-form';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { Button } from '@/shared/ui/button';
import { PasswordField } from '@/shared/ui/password-field';
import { useToast } from '@/shared/ui/toast';

import { useChangePassword } from '../viewmodel/use-change-password';
import { useErrorWords } from '../viewmodel/use-error-words';

import { Failure } from './failure';
import { useRefocus } from './use-refocus';

const FIELDS = [
  { name: 'currentPassword', label: 'currentPassword', autoComplete: 'current-password' },
  { name: 'newPassword', label: 'newPassword', autoComplete: 'new-password' },
  { name: 'repeated', label: 'repeatPassword', autoComplete: 'new-password' },
] as const;

/** What is not sent, and the field that is about. */
const NOT_SENT = {
  short: { words: 'passwordShort', field: 'newPassword' },
  long: { words: 'passwordLong', field: 'newPassword' },
  differs: { words: 'passwordDiffers', field: 'repeated' },
} as const;

interface PasswordFormProps {
  readonly email: string;
  /** The password was changed, or may have been: either way the device codes made before are no good. */
  onCodesEnded(): void;
}

/** The old app's form for changing the password. */
export function PasswordForm(props: Readonly<PasswordFormProps>) {
  const { email } = props;
  const t = useTranslations('session.settings');
  const words = useErrorWords();
  const toast = useToast();
  const sayWrong = (text: string) => {
    toast(text, { tone: 'error' });
  };
  // Stays under the form, until the next try or until the person types: it says which password to use now.
  const [unanswered, setUnanswered] = useState<'changeFailed' | 'changeLost'>();
  // The passing message is gone in seconds. This keeps it at the field it is about.
  const [wrong, setWrong] = useState<{ field: (typeof FIELDS)[number]['name']; words: string }>();
  const wrongId = useId();
  // A button loses the focus while it is disabled. This says where it goes once the answer is there.
  const wantedRef = useRef<'button' | 'current'>(undefined);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { form, currentRefusals, newRefusals } = useChangePassword({
    changed: () => {
      wantedRef.current = 'current';
      toast(t('passwordChanged'));
      props.onCodesEnded();
    },
    notSent: (why) => {
      wantedRef.current = 'button';
      const { words: key, field } = NOT_SENT[why];
      sayWrong(t(key));
      setWrong({ field, words: t(key) });
    },
    failed: (code, retryAfter) => {
      // A wrong password sends the focus to its own field, below.
      const text = words.of(code, retryAfter);
      if (code === 'WRONG_PASSWORD') setWrong({ field: 'currentPassword', words: text });
      else wantedRef.current = 'button';
      sayWrong(text);
    },
    unanswered: (code) => {
      wantedRef.current = 'button';
      setUnanswered(code === 'UNREACHABLE' ? 'changeLost' : 'changeFailed');
      props.onCodesEnded();
    },
  });
  // The current one last: of two that are turned down at once, it gets the focus.
  const newRef = useRefocus(newRefusals);
  const currentRef = useRefocus(currentRefusals);
  const refs = { currentPassword: currentRef, newPassword: newRef, repeated: undefined };
  const isSending = useSelector(form.store, (state) => state.isSubmitting);
  const attempts = useSelector(form.store, (state) => state.submissionAttempts);
  useEffect(() => {
    if (isSending || wantedRef.current === undefined) return;
    const current = currentRef.current?.querySelector('input');
    (wantedRef.current === 'current' ? current : buttonRef.current)?.focus();
    wantedRef.current = undefined;
  }, [isSending, attempts, currentRef]);
  return (
    <form
      noValidate
      className="py-3"
      onSubmit={(event) => {
        event.preventDefault();
        setUnanswered(undefined);
        setWrong(undefined);
        void form.handleSubmit();
      }}
    >
      {/* For password managers: whose password is changed. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <div className="flex flex-wrap items-end gap-2">
        {FIELDS.map(({ name, label, autoComplete }) => (
          <div key={name} ref={refs[name]} className="min-w-[180px] flex-1">
            <form.Field name={name}>
              {(field) => (
                <form.Subscribe selector={(state) => state.submissionAttempts}>
                  {(attempt) => (
                    <PasswordField
                      label={t(label)}
                      name={field.name}
                      autoComplete={autoComplete}
                      attempt={attempt}
                      error={words.field(field.state.meta.errors)}
                      wrongId={wrong?.field === name ? wrongId : undefined}
                      value={field.state.value}
                      onChange={(event) => {
                        setUnanswered(undefined);
                        if (wrong?.field === name) setWrong(undefined);
                        field.handleChange(event.target.value);
                      }}
                    />
                  )}
                </form.Subscribe>
              )}
            </form.Field>
          </div>
        ))}
        <form.Subscribe
          selector={({ isSubmitting, values }) =>
            isSubmitting || values.currentPassword === '' || values.newPassword === ''
          }
        >
          {(isDisabled) => (
            <Button ref={buttonRef} size="sm" type="submit" disabled={isDisabled}>
              {t('changePassword')}
            </Button>
          )}
        </form.Subscribe>
      </div>
      {/* Only the field reads this: the passing message has already said it aloud. */}
      {wrong !== undefined && (
        <span id={wrongId} hidden>
          {wrong.words}
        </span>
      )}
      {unanswered !== undefined && (
        <div className="mt-2">
          {/* The focus stays with the button, as after the other failures of this form. */}
          <Failure words={t(unanswered)} isQuiet />
        </div>
      )}
    </form>
  );
}
