'use client';

import { useTranslations } from 'next-intl';

import type { useClassLink } from '@/features/people/viewmodel/use-class-link';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { TextField } from '@/shared/ui/text-field';

import { CourseChoices } from './course-choices';
import { ProblemNote } from './problem-note';

const NUMBERS = ['maxUses', 'validDays'] as const;

/** One link for a group chat. */
export function InviteClass({ classLink }: { readonly classLink: ReturnType<typeof useClassLink> }) {
  const t = useTranslations('admin');
  const words = useErrorWords();
  const { form } = classLink;

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <p className="hint">{t('invite.classNote')}</p>
      <form.Subscribe selector={(state) => state.submissionAttempts}>
        {(attempt) => (
          <>
            <form.Field name="label">
              {(field) => (
                <TextField
                  label={t('invite.label')}
                  error={words.field(field.state.meta.errors)}
                  attempt={attempt}
                  name={field.name}
                  autoComplete="off"
                  value={field.state.value}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                  }}
                />
              )}
            </form.Field>
            <div className="grid gap-3 sm:grid-cols-2">
              {NUMBERS.map((name) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <TextField
                      label={t(`invite.${name}`)}
                      error={words.field(field.state.meta.errors)}
                      attempt={attempt}
                      name={field.name}
                      type="number"
                      min={1}
                      value={Number.isNaN(field.state.value) ? '' : field.state.value}
                      onChange={(event) => {
                        field.handleChange(event.target.valueAsNumber);
                      }}
                    />
                  )}
                </form.Field>
              ))}
            </div>
          </>
        )}
      </form.Subscribe>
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
      <Button type="submit" variant="primary">
        {t('invite.makeClass')}
      </Button>
      <ProblemNote code={classLink.errorCode} />
    </form>
  );
}
