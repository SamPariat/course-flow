'use client';

import { useTranslations } from 'next-intl';

import { useCourses } from '@/features/people/viewmodel/use-courses';
import { Checkbox } from '@/shared/ui/checkbox';
import { Spinner } from '@/shared/ui/spinner';

interface CourseChoicesProps {
  readonly value: readonly string[];
  onChange(courseIds: string[]): void;
}

/** The courses to give with an invite. */
export function CourseChoices(props: Readonly<CourseChoicesProps>) {
  const { value } = props;
  const t = useTranslations('admin');
  const { courses, isLoading } = useCourses();
  return (
    <fieldset>
      <legend className="label">{t('invite.courses')}</legend>
      {isLoading && <Spinner />}
      {!isLoading && courses.length === 0 && <p className="hint">{t('invite.noCourses')}</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {courses.map((course) => (
          <Checkbox
            key={course.id}
            label={<span translate="no">{course.name}</span>}
            checked={value.includes(course.id)}
            onChange={(isChecked) => {
              const rest = value.filter((id) => id !== course.id);
              props.onChange(isChecked ? [...rest, course.id] : rest);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
