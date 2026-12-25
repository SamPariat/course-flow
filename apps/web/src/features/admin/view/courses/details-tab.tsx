'use client';

import { useTranslations } from 'next-intl';

import { useCourseDetails } from '@/features/courses/viewmodel/use-course-details';
import { useCourseStudents } from '@/features/courses/viewmodel/use-course-students';
import type { ManagedCourse } from '@/features/courses/viewmodel/use-managed-courses';
import { useSubjects } from '@/features/courses/viewmodel/use-subjects';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { SectionCard } from '@/shared/ui/section-card';
import { useLeaveGuard } from '@/shared/ui/use-leave-guard';

import { FormText } from './form-text';
import { SubjectChoice } from './subject-choice';
import { SubjectNameForm } from './subject-name-form';
import { TroubleNote } from './trouble-note';
import { VisibilityChoice } from './visibility-choice';

export function DetailsTab({ course }: { readonly course: ManagedCourse }) {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const shouldGoOn = useConfirm();
  const { subjects } = useSubjects();
  const { total } = useCourseStudents(course.id);
  const { form, isUnsaved, isPending, isSaved, trouble } = useCourseDetails(course);
  useLeaveGuard(isUnsaved);

  const save = async () => {
    const isLimiting = course.visibility === 'EVERYONE' && form.state.values.visibility === 'ASSIGNED';
    if (isLimiting) {
      const isYes = await shouldGoOn({
        title: t('details.limitTitle', { name: course.name }),
        message: total === undefined ? t('details.limitBodyUnknown') : t('details.limitBody', { count: total }),
        confirmLabel: t('details.limitConfirm'),
        danger: true,
      });
      if (!isYes) return;
    }
    await form.handleSubmit();
  };

  return (
    <>
      <SectionCard title={t('details.title')}>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <form.Subscribe selector={(state) => state.submissionAttempts}>
            {(attempt) => (
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <form.Field name="name">
                  {(field) => <FormText field={field} label={t('form.name')} attempt={attempt} />}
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
            )}
          </form.Subscribe>
          <form.Field name="subjectId">
            {(field) => (
              <SubjectChoice
                value={field.state.value}
                subjects={subjects ?? [course.subject]}
                error={words.field(field.state.meta.errors)}
                hint={t('details.subjectHint')}
                onChange={(id) => {
                  field.handleChange(id);
                }}
              />
            )}
          </form.Field>
          <form.Field name="visibility">
            {(field) => (
              <>
                <VisibilityChoice
                  value={field.state.value === 'EVERYONE' ? 'EVERYONE' : 'ASSIGNED'}
                  onChange={(visibility) => {
                    field.handleChange(visibility);
                  }}
                />
                {course.visibility === 'EVERYONE' && field.state.value === 'ASSIGNED' && (
                  <p role="status" className="text-[12.5px] text-amber-300">
                    {t('details.limitHint')}
                  </p>
                )}
              </>
            )}
          </form.Field>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? t('details.saving') : t('details.save')}
          </Button>
          <p role="status" className="hint empty:hidden">
            {isSaved && !isPending && !isUnsaved && t('saved')}
          </p>
          <TroubleNote trouble={trouble} />
        </form>
      </SectionCard>
      <SubjectNameForm key={course.subject.id} subject={course.subject} />
    </>
  );
}
