'use client';

import { useTranslations } from 'next-intl';

import type { useInvitePeople } from '@/features/people/viewmodel/use-invite-people';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { TextField } from '@/shared/ui/text-field';

import { CourseChoices } from './course-choices';
import { ProblemNote } from './problem-note';

const TEXTS = ['email', 'displayName'] as const;

export function InviteOne({ invite }: { readonly invite: ReturnType<typeof useInvitePeople> }) {
  const t = useTranslations('admin');
  const words = useErrorWords();
  const { form } = invite;

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {TEXTS.map((name) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <form.Subscribe selector={(state) => state.submissionAttempts}>
                {(attempt) => (
                  <TextField
                    label={t(name === 'email' ? 'invite.email' : 'invite.name')}
                    error={words.field(field.state.meta.errors)}
                    attempt={attempt}
                    name={field.name}
                    type={name === 'email' ? 'email' : 'text'}
                    autoComplete="off"
                    value={field.state.value}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                    }}
                  />
                )}
              </form.Subscribe>
            )}
          </form.Field>
        ))}
      </div>
      <form.Field name="courseIds">
        {(field) => (
          <CourseChoices
            value={field.state.value}
            onChange={(ids) => {
              field.handleChange(ids);
            }}
          />
        )}
      </form.Field>
      <Button type="submit" variant="primary" disabled={invite.isPending}>
        {invite.isPending ? t('invite.sending') : t('invite.send')}
      </Button>
      <ProblemNote code={invite.errorCode} />
    </form>
  );
}
