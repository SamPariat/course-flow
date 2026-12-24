'use client';

import { useForm } from '@tanstack/react-form';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import { useForgetOnLeave } from './use-forget-on-leave';
import { useSecretSend } from './use-secret-send';

interface Typed {
  readonly email: string;
  readonly password: string;
}

/** Signing in with an e-mail address and a password. */
export function usePasswordSignIn() {
  const { sessions, gate } = useContainer();
  const [refusals, setRefusals] = useState(0);
  const sign = useSecretSend(
    async ({ email, password }: Typed) => sessions.signIn(email, password),
    () => {
      gate.signedIn();
    },
  );

  const form = useForm({
    defaultValues: { email: '', password: '' },
    validators: {
      onSubmit: ({ value }) =>
        Problems.onForm(Problems.missing({ email: value.email.trim(), password: value.password })),
      onSubmitAsync: async ({ value }) => {
        try {
          await sign.send({ email: value.email.trim(), password: value.password });
          form.setFieldValue('password', '');
          return;
        } catch (error) {
          const fields = Problems.ofFields(error, ['email', 'password']);
          if (Problems.refusesPassword(error, 'password')) {
            form.setFieldValue('password', '');
            setRefusals((count) => count + 1);
          }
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
    isDone: sign.isDone,
    errorCode: sign.errorCode,
    retryAfter: sign.retryAfter,
    /** How often the password was taken back after a refusal. */
    refusals,
    isPasswordRefused: Problems.refusesPassword(sign.error, 'password'),
  };
}
