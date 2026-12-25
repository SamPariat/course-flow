'use client';

import { useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** The subject's syllabus: null while it has none, undefined until that is known. */
export function useSyllabus(subjectId: string) {
  const { syllabi } = useContainer();
  const read = useQuery(syllabi.read(subjectId));
  return {
    syllabus: read.data?.syllabus,
    errorCode: read.data === undefined ? Problems.codeOfFailure(read.error) : undefined,
    retry: () => {
      void read.refetch();
    },
  };
}

/** The documents that came with CourseFlow for this subject. Only for whoever may edit the syllabus. */
export function useReceivedSyllabi(subjectId: string, canEdit: boolean) {
  const { syllabi } = useContainer();
  const options = syllabi.received(subjectId);
  const list = useQuery({ ...options, enabled: canEdit && options.enabled !== false });
  return {
    documents: list.data?.receivedSyllabi,
    // A failed read in the background leaves what there is.
    errorCode: list.data === undefined ? Problems.codeOfFailure(list.error) : undefined,
    retry: () => {
      void list.refetch();
    },
  };
}
