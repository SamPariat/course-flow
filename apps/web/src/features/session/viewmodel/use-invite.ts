'use client';

import { useForm } from '@tanstack/react-form';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { InvitePersonInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import type { Acceptance } from '../model/invite-repository';

import { useForgetOnLeave } from './use-forget-on-leave';
import { usePageSecret } from './use-page-secret';
import { useSecretSend } from './use-secret-send';

const nameSchema = InvitePersonInputSchema.pick({ displayName: true });
const classSchema = InvitePersonInputSchema.pick({ displayName: true, email: true });

/** The page an invite or sign-in link opens: what it is, and the form that uses it. */
export function useInvite() {
  const { invites, gate, page } = useContainer();
  const { isRead, secret } = usePageSecret();
  const [refusals, setRefusals] = useState(0);

  const accept = useSecretSend(
    async (acceptance: Acceptance) => invites.accept(acceptance),
    () => {
      gate.signedIn();
    },
  );
  const look = useQuery(
    // eslint-disable-next-line @tanstack/query/exhaustive-deps -- the number stands for the secret, which must not be in a key.
    queryOptions({
      queryKey: ['rest', 'invite', secret?.id],
      queryFn: async () => invites.look(secret?.value ?? ''),
      enabled: secret !== undefined && !accept.isDone,
      staleTime: Infinity,
      gcTime: 0,
    }),
  );
  const kind = look.data?.kind;

  const form = useForm({
    defaultValues: { displayName: look.data?.displayName ?? '', email: '', password: '' },
    validators: {
      onSubmit: ({ value }) => {
        const details = { displayName: value.displayName.trim(), email: value.email.trim() };
        const password = Problems.ofNewPassword(value.password);
        const fields = {
          ...(kind === 'personal' && Problems.ofInput(nameSchema, details)),
          ...(kind === 'class' && Problems.ofInput(classSchema, details)),
          ...(password !== undefined && { password }),
        };
        return Object.keys(fields).length === 0 ? undefined : { fields };
      },
      onSubmitAsync: async ({ value }) => {
        const named = { displayName: value.displayName.trim(), timeZone: page.timeZone() };
        try {
          await accept.send({
            token: secret?.value ?? '',
            password: value.password,
            ...(kind !== 'sign_in' && named),
            ...(kind === 'class' && { email: value.email.trim() }),
          });
          form.setFieldValue('password', '');
          return;
        } catch (error) {
          if (Problems.refusesPassword(error, 'password')) {
            form.setFieldValue('password', '');
            setRefusals((count) => count + 1);
          }
          const fields = Problems.ofFields(error, ['displayName', 'email', 'password']);
          return Problems.onForm(fields);
        }
      },
    },
  });
  useForgetOnLeave(() => {
    form.setFieldValue('password', '');
  });

  const status = () => {
    if (accept.isDone) return 'accepted';
    if (!isRead) return 'reading';
    if (secret === undefined) return 'no-link';
    if (look.data !== undefined) return 'ready';
    return look.isError ? 'failed' : 'looking';
  };
  const failure = accept.error ?? look.error;

  return {
    status: status(),
    invite: look.data,
    form,
    isAccepted: accept.isDone,
    retry: () => {
      void look.refetch();
    },
    errorCode: Problems.codeOfFailure(failure),
    retryAfter: Problems.retryAfterOf(failure),
    /** How often the password was taken back because it was turned down. */
    refusals,
    isPasswordRefused: Problems.refusesPassword(accept.error, 'password'),
  } as const;
}
