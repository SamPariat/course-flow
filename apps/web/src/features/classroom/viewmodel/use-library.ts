'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

import { LibraryFilter, type LibraryFilters, type LibraryItem, type Subject } from '../model/library-filter';

export type { LibraryFilters, LibraryItem } from '../model/library-filter';

export const itemStatuses: readonly LibraryItem['status'][] = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'];
export const itemKinds: readonly LibraryItem['kind'][] = ['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE'];

const filter = new LibraryFilter();
const NOTHING: LibraryFilters = { words: '', subjectId: '', kind: '', status: '' };

/** Everything the person's courses have published, with the old library's filters. */
export function useLibrary() {
  const { library } = useContainer();
  const list = useQuery(library.list());
  const [filters, setFilters] = useState(NOTHING);
  const all = list.data?.library;
  const shown = filter.apply(all ?? [], filters);
  const subjects: readonly Subject[] = filter.subjects(all ?? []);

  return {
    total: all?.length,
    subjects,
    groups: subjects
      .map((subject) => ({ subject, items: shown.filter(({ course }) => course.subject.id === subject.id) }))
      .filter(({ items }) => items.length > 0),
    shown: shown.length,
    filters,
    choose: (chosen: Partial<LibraryFilters>) => {
      setFilters((now) => ({ ...now, ...chosen }));
    },
    // Switched off, nothing of what was loaded before may stay up.
    errorCode:
      all === undefined || Problems.codeOfFailure(list.error) === 'FEATURE_OFF'
        ? Problems.codeOfFailure(list.error)
        : undefined,
    retry: () => {
      void list.refetch();
    },
  };
}
