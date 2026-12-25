'use client';

import { useForm } from '@tanstack/react-form';
import { useState } from 'react';

import { type ErrorCode, Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import { useForgetOnLeave } from './use-forget-on-leave';
import { useSecretSend } from './use-secret-send';

interface Typed {
  readonly current: string;
  readonly next: string;
}

/** What the old app said in a message of its own, not at a field. */
export interface PasswordNews {
  changed(): void;
  notSent(why: 'differs' | 'long' | 'short'): void;
  failed(code: ErrorCode, retryAfter: number | undefined): void;
  /** The password may have been changed. */
  unanswered(code: ErrorCode): void;
}

function whyNot(next: string, repeated: string): 'differs' | 'long' | 'short' | undefined {
  const wrong = Problems.ofNewPassword(next);
  if (wrong === 'field.passwordShort') return 'short';
  if (wrong === 'field.passwordLong') return 'long';
  return next === repeated ? undefined : 'differs';
}

/** Changing the password in Settings, which asks for the current one. */
export function useChangePassword(news: PasswordNews) {
  const { sessions } = useContainer();
  // How often each password was taken back because it was turned down.
  const [currentRefusals, setCurrentRefusals] = useState(0);
  const [newRefusals, setNewRefusals] = useState(0);
  const change = useSecretSend(
    async ({ current, next }: Typed) => sessions.changePassword(current, next),
    () => {
      news.changed();
    },
  );

  const form = useForm({
    defaultValues: { currentPassword: '', newPassword: '', repeated: '' },
    validators: {
      onSubmitAsync: async ({ value }) => {
        const { currentPassword, newPassword, repeated } = value;
        if (currentPassword === '' || newPassword === '') return;
        const why = whyNot(newPassword, repeated);
        if (why !== undefined) {
          news.notSent(why);
          return;
        }
        try {
          await change.send({ current: currentPassword, next: newPassword });
          forget();
          return;
        } catch (error) {
          if (Problems.isCancelled(error)) return;
          if (Problems.refusesPassword(error, 'newPassword')) {
            form.setFieldValue('newPassword', '');
            form.setFieldValue('repeated', '');
            setNewRefusals((count) => count + 1);
          }
          if (Problems.refusesPassword(error, 'currentPassword')) {
            form.setFieldValue('currentPassword', '');
            setCurrentRefusals((count) => count + 1);
          }
          const fields = Problems.ofFields(error, ['currentPassword', 'newPassword']);
          if (fields !== undefined) return Problems.onForm(fields);
          if (Problems.isUnanswered(error)) news.unanswered(Problems.codeOf(error));
          else news.failed(Problems.codeOf(error), Problems.retryAfterOf(error));
          return;
        }
      },
    },
  });
  function forget() {
    form.setFieldValue('currentPassword', '');
    form.setFieldValue('newPassword', '');
    form.setFieldValue('repeated', '');
  }
  useForgetOnLeave(forget);

  return { form, currentRefusals, newRefusals };
}
