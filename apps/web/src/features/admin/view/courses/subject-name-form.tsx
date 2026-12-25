'use client';

import { useTranslations } from 'next-intl';

import { useSubjectName } from '@/features/courses/viewmodel/use-subject-name';
import { Button } from '@/shared/ui/button';
import { SectionCard } from '@/shared/ui/section-card';
import { useLeaveGuard } from '@/shared/ui/use-leave-guard';

import { FormText } from './form-text';
import { TroubleNote } from './trouble-note';

interface SubjectNameFormProps {
  readonly subject: { readonly id: string; readonly name: string; readonly short: string };
}

export function SubjectNameForm({ subject }: SubjectNameFormProps) {
  const t = useTranslations('courses');
  const { form, isUnsaved, isPending, isSaved, trouble } = useSubjectName(subject);
  useLeaveGuard(isUnsaved);
  return (
    <SectionCard title={t('subject.title')}>
      <form
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <p className="hint">{t('subject.hint')}</p>
        <form.Subscribe selector={(state) => state.submissionAttempts}>
          {(attempt) => (
            <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
              <form.Field name="name">
                {(field) => <FormText field={field} label={t('form.subjectName')} attempt={attempt} />}
              </form.Field>
              <form.Field name="short">
                {(field) => <FormText field={field} label={t('form.subjectShort')} attempt={attempt} />}
              </form.Field>
            </div>
          )}
        </form.Subscribe>
        <Button type="submit" disabled={isPending}>
          {isPending ? t('details.saving') : t('subject.save')}
        </Button>
        <p role="status" className="hint empty:hidden">
          {isSaved && !isPending && !isUnsaved && t('saved')}
        </p>
        {/* A clash is said at the short code. */}
        <TroubleNote trouble={trouble} isSaid={trouble?.code === 'CONFLICT'} />
      </form>
    </SectionCard>
  );
}
