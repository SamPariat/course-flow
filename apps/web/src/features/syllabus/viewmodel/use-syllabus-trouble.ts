'use client';

import { useSyncExternalStore } from 'react';

import { useContainer } from '@/shared/providers/container-context';

/** Whether changes of this syllabus were not saved, so that a tab that hides it can say so. */
// eslint-disable-next-line unicorn/consistent-boolean-name -- a hook is named for what it watches.
export function useSyllabusTrouble(subjectId: string): boolean {
  const queue = useContainer().syllabusDesk.of(subjectId);
  const { problem, refused, kept } = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);
  return problem !== undefined || refused.length > 0 || kept.length > 0;
}
