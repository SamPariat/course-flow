'use client';

import { useForm } from '@tanstack/react-form';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import { useForgetOnLeave } from './use-forget-on-leave';
import { useSecretSend } from './use-secret-send';

function isReady(value: { readonly password: string; readonly word: string }): boolean {
  return value.password !== '' && value.word.trim().toLowerCase() === 'delete';
}

/** Deleting the account for good. It asks for the password and the word: an open browser is not enough. */
export function useDeleteAccount(onUnanswered?: () => void) {
  const { sessions, gate } = useContainer();
  const [refusals, setRefusals] = useState(0);
  const remove = useSecretSend(
    async (password: string) => sessions.deleteAccount(password),
    () => {
      gate.signedOut();
    },
  );
  const form = useForm({
    defaultValues: { password: '', word: '' },
    validators: {
      onSubmitAsync: async ({ value }) => {
        if (!isReady(value)) return;
        try {
          await remove.send(value.password);
          form.setFieldValue('password', '');
          return;
        } catch (error) {
          if (Problems.refusesPassword(error, 'password')) {
            form.setFieldValue('password', '');
            setRefusals((count) => count + 1);
          }
          if (Problems.isUnanswered(error)) onUnanswered?.();
          const fields = Problems.ofFields(error, ['password']);
          return Problems.onForm(fields);
        }
      },
    },
  });
  useForgetOnLeave(() => {
    form.setFieldValue('password', '');
  });

  return {
    form,
    isReady,
    isDone: remove.isDone,
    errorCode: remove.errorCode,
    retryAfter: remove.retryAfter,
    refusals,
    isUnanswered: Problems.isUnanswered(remove.error),
    isPasswordRefused: Problems.refusesPassword(remove.error, 'password'),
  };
}
