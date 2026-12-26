'use client';

import type { ManagedCourse } from '@/features/courses/viewmodel/use-managed-courses';

import { EditorsCard } from './editors-card';
import { GiveCard } from './give-card';
import { StudentsCard } from './students-card';

export function PeopleTab({ course }: { readonly course: ManagedCourse }) {
  return (
    <>
      <StudentsCard course={course} />
      <GiveCard courseId={course.id} />
      <EditorsCard courseId={course.id} />
    </>
  );
}
