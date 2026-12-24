'use client';

import { useForm } from '@tanstack/react-form';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { InvitePersonInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import type { OwnerSignIn } from '../model/owner-repository';

import { useForgetOnLeave } from './use-forget-on-leave';
import { useSecretSend } from './use-secret-send';

/** The same limits as for an invite, which the REST address shares. */
const detailsSchema = InvitePersonInputSchema.pick({ email: true, displayName: true });

/** The owner's way in with the setup code. The very first time, a second step asks who the owner is. */
export function useOwnerSignIn() {
  const { owner, gate, page } = useContainer();
  const [step, setStep] = useState<'code' | 'details'>('code');
  const [refusals, setRefusals] = useState(0);
  const signIn = useSecretSend(
    async (request: OwnerSignIn) => owner.signIn(request),
    () => {
      gate.signedIn();
    },
  );

  const form = useForm({
    defaultValues: { code: '', password: '', email: '', displayName: '' },
    validators: {
      onSubmit: ({ value }) => {
        const password = Problems.ofNewPassword(value.password);
        const details = { email: value.email.trim(), displayName: value.displayName.trim() };
        const fields = {
          ...Problems.missing({ code: value.code }),
          ...(password !== undefined && { password }),
          ...(step === 'details' && Problems.ofInput(detailsSchema, details)),
        };
        return Object.keys(fields).length === 0 ? undefined : { fields };
      },
      onSubmitAsync: async ({ value }) => {
        const details = {
          email: value.email.trim(),
          displayName: value.displayName.trim(),
          timeZone: page.timeZone(),
        };
        try {
          await signIn.send({ code: value.code, password: value.password, ...(step === 'details' && details) });
          forget();
          return;
        } catch (error) {
          if (Problems.codeOf(error) === 'OWNER_DETAILS_NEEDED') setStep('details');
          if (Problems.refusesPassword(error, 'password')) {
            form.setFieldValue('password', '');
            setRefusals((count) => count + 1);
          }
          const fields = Problems.ofFields(error, ['code', 'password', 'email', 'displayName']);
          return Problems.onForm(fields);
        }
      },
    },
  });
  function forget() {
    form.setFieldValue('code', '');
    form.setFieldValue('password', '');
  }
  useForgetOnLeave(forget);

  const { errorCode } = signIn;
  return {
    step,
    form,
    isDone: signIn.isDone,
    errorCode: errorCode === 'OWNER_DETAILS_NEEDED' ? undefined : errorCode,
    retryAfter: signIn.retryAfter,
    /** How often the password was taken back because it was turned down. */
    refusals,
    isPasswordRefused: Problems.refusesPassword(signIn.error, 'password'),
  };
}
