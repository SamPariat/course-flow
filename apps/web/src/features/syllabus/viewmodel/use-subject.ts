'use client';

import { useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/**
 * One subject by its id, with what the person may do to it. The API has no query for one subject, so it is found among
 * the courses the person may see.
 */
export function useSubject(subjectId: string) {
  const { syllabi } = useContainer();
  const list = useQuery(syllabi.subjects());
  const subject = list.data?.courses.find((course) => course.subject.id === subjectId)?.subject;
  return {
    subject,
    isLoading: list.isPending,
    isMissing: list.data !== undefined && subject === undefined,
    canEdit: subject?.can.editSyllabus === true,
    errorCode: list.data === undefined ? Problems.codeOfFailure(list.error) : undefined,
    retry: () => {
      void list.refetch();
    },
  };
}
