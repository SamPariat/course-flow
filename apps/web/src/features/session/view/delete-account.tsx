'use client';

import { useTranslations } from 'next-intl';
import { type ChangeEvent, useId, useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { PasswordField } from '@/shared/ui/password-field';
import { TextField } from '@/shared/ui/text-field';

import { useDeleteAccount } from '../viewmodel/use-delete-account';
import { useErrorWords } from '../viewmodel/use-error-words';

import { Failure } from './failure';
import { SettingRow } from './setting-row';
import { useRefocus } from './use-refocus';

interface DeleteAccountProps {
  /** The account may have been deleted, or not: nothing says. */
  onUnanswered(): void;
}

function DeleteDialog(props: Readonly<DeleteAccountProps & { close(): void }>) {
  const t = useTranslations('session.settings');
  const words = useErrorWords();
  const formId = useId();
  const { form, isReady, isDone, errorCode, retryAfter, refusals, isUnanswered, isPasswordRefused } = useDeleteAccount(
    () => {
      props.onUnanswered();
    },
  );
  const passwordRef = useRefocus(refusals);
  // Not while the answer is on its way: closing would look like cancelling, and the account is being deleted.
  const close = () => {
    if (!form.state.isSubmitting) props.close();
  };
  const refused = () => {
    if (isUnanswered) return t(errorCode === 'UNREACHABLE' ? 'deleteLost' : 'deleteFailed');
    return errorCode === 'CONFLICT' ? t('lastOwner') : words.of(errorCode, retryAfter);
  };
  const fields = [
    { name: 'password', label: t('yourPassword') },
    { name: 'word', label: t('deleteWord') },
  ] as const;
  return (
    <form.Subscribe selector={(state) => [state.isSubmitting, isReady(state.values)] as const}>
      {([isSubmitting, ready]) => (
        <Dialog
          open
          onClose={close}
          isCloseDisabled={isSubmitting}
          title={t('deleteTitle')}
          size="sm"
          footer={
            <>
              <Button disabled={isSubmitting} onClick={close}>
                {t('keep')}
              </Button>
              <Button type="submit" form={formId} variant="danger" disabled={!ready || isSubmitting || isDone}>
                {isSubmitting ? t('deleting') : t('forGood')}
              </Button>
            </>
          }
        >
          <form
            id={formId}
            noValidate
            className="space-y-3 text-[13.5px] text-zinc-300"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <p>{t('deleteWarning')}</p>
            {fields.map(({ name, label }) => (
              <div key={name} ref={name === 'password' ? passwordRef : undefined}>
                <form.Field name={name}>
                  {(field) => {
                    const shared = {
                      label,
                      name,
                      error: words.field(field.state.meta.errors),
                      value: field.state.value,
                      onChange: (event: ChangeEvent<HTMLInputElement>) => {
                        field.handleChange(event.target.value);
                      },
                    };
                    return name === 'password' ? (
                      <PasswordField {...shared} autoComplete="current-password" />
                    ) : (
                      <TextField {...shared} autoComplete="off" />
                    );
                  }}
                </form.Field>
              </div>
            ))}
            {errorCode !== undefined && <Failure words={refused()} isQuiet={isPasswordRefused} />}
          </form>
        </Dialog>
      )}
    </form.Subscribe>
  );
}

export function DeleteAccount(props: Readonly<DeleteAccountProps>) {
  const t = useTranslations('session.settings');
  const [isOpen, setIsOpen] = useState(false);
  return (
    <SettingRow label={t('deleteLabel')} hint={t('deleteHint')}>
      <Button
        size="sm"
        variant="danger"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t('delete')}
      </Button>
      {/* Made anew each time, so nothing typed or refused before is left in it. */}
      {isOpen && (
        <DeleteDialog
          onUnanswered={() => {
            props.onUnanswered();
          }}
          close={() => {
            setIsOpen(false);
          }}
        />
      )}
    </SettingRow>
  );
}
