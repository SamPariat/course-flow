'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useNewCourse } from '@/features/courses/viewmodel/use-new-course';
import { useSubjects } from '@/features/courses/viewmodel/use-subjects';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { SectionCard } from '@/shared/ui/section-card';
import { useLeaveGuard } from '@/shared/ui/use-leave-guard';

import { FormText } from './form-text';
import { SubjectChoice } from './subject-choice';
import { TroubleNote } from './trouble-note';
import { VisibilityChoice } from './visibility-choice';

interface NewCourseProps {
  onMade(courseId: string): void;
  onCancel(): void;
}

/** The owner makes a course, in a subject that exists or a new one. */
export function NewCourse(props: Readonly<NewCourseProps>) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const { subjects } = useSubjects();
  const { form, earlierId, isUnsaved, isPending, trouble } = useNewCourse((courseId) => {
    props.onMade(courseId);
  });
  useLeaveGuard(isUnsaved);

  return (
    <SectionCard title={t('new')}>
      <form
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(state) => state.submissionAttempts}>
          {(attempt) => (
            <>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <form.Field name="name">
                  {(field) => (
                    <FormText
                      readOnly={isPending}
                      field={field}
                      label={t('form.name')}
                      attempt={attempt}
                      // eslint-disable-next-line jsx-a11y-x/no-autofocus -- Opened by the person, to type here.
                      autoFocus
                    />
                  )}
                </form.Field>
                <form.Field name="colour">
                  {(field) => (
                    <FormText
                      field={field}
                      label={t('form.colour')}
                      attempt={attempt}
                      type="color"
                      className="h-9 !w-20 p-1"
                    />
                  )}
                </form.Field>
              </div>
              <form.Field name="subjectId">
                {(field) => (
                  <SubjectChoice
                    value={field.state.value}
                    subjects={subjects ?? []}
                    isNewOffered
                    error={words.field(field.state.meta.errors)}
                    onChange={(id) => {
                      field.handleChange(id);
                    }}
                  />
                )}
              </form.Field>
              <form.Subscribe selector={(state) => state.values.subjectId}>
                {(subjectId) =>
                  subjectId === '' && (
                    <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
                      <form.Field name="subjectName">
                        {(field) => (
                          <FormText
                            field={field}
                            label={t('form.subjectName')}
                            attempt={attempt}
                            readOnly={isPending}
                          />
                        )}
                      </form.Field>
                      <form.Field name="subjectShort">
                        {(field) => (
                          <FormText
                            field={field}
                            label={t('form.subjectShort')}
                            attempt={attempt}
                            readOnly={isPending}
                          />
                        )}
                      </form.Field>
                    </div>
                  )
                }
              </form.Subscribe>
              <form.Field name="visibility">
                {(field) => (
                  <VisibilityChoice
                    value={field.state.value}
                    onChange={(visibility) => {
                      field.handleChange(visibility);
                    }}
                  />
                )}
              </form.Field>
            </>
          )}
        </form.Subscribe>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? t('form.making') : t('form.make')}
          </Button>
          <Button
            variant="ghost"
            disabled={isPending}
            onClick={() => {
              props.onCancel();
            }}
          >
            {t('form.cancel')}
          </Button>
        </div>
        <TroubleNote trouble={trouble} />
        {earlierId !== undefined && (
          <Link href={`/admin/courses/view?id=${encodeURIComponent(earlierId)}`} className="text-[13px] underline">
            {t('form.openMade')}
          </Link>
        )}
      </form>
    </SectionCard>
  );
}
