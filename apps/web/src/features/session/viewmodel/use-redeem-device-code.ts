'use client';

import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import { usePageSecret } from './use-page-secret';

/** Spaces and dashes are how a code is written down, not part of it. */
const plain = (code: string) => code.replaceAll(/[\s-]/gu, '').toUpperCase();

/** Typing a code from a signed-in device, or opening what its QR code holds. */
export function useRedeemDeviceCode() {
  const { deviceLinks, gate } = useContainer();
  const { isRead, secret } = usePageSecret();
  const redeem = useMutation({
    mutationFn: async (code: string) => deviceLinks.redeem(code),
    onSuccess: () => {
      gate.signedIn();
    },
    gcTime: 0,
  });

  const form = useForm({
    defaultValues: { code: secret?.value ?? '' },
    validators: {
      onSubmit: ({ value }) => (plain(value.code) === '' ? { fields: { code: 'field.required' } } : undefined),
      onSubmitAsync: async ({ value }) => {
        try {
          await redeem.mutateAsync(plain(value.code));
          return;
        } catch (error) {
          const fields = Problems.ofFields(error, ['code']);
          return Problems.onForm(fields);
        }
      },
    },
  });

  return {
    form,
    isRead,
    hasCode: secret !== undefined,
    isDone: redeem.isSuccess,
    errorCode: Problems.codeOfFailure(redeem.error),
    retryAfter: Problems.retryAfterOf(redeem.error),
  };
}
