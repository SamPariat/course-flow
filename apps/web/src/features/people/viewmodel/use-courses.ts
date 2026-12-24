'use client';

import { useQuery } from '@tanstack/react-query';

import { useContainer } from '@/shared/providers/container-context';

/** The courses a person can be given. */
export function useCourses() {
  const { people } = useContainer();
  const courses = useQuery(people.courses());
  return { courses: courses.data?.courses ?? [], isLoading: courses.isPending };
}
