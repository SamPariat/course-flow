'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useContainer } from '@/shared/providers/container-context';

import { useCarefulSend } from './use-careful-send';

/** The API takes no more at once. */
const MOST = 500;

/** Choosing several people and giving them the course. Who was chosen stays chosen until it was given. */
export function useGiveCourse(courseId: string) {
  const { courses } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const give = useMutation(courses.give());
  const [chosen, setChosen] = useState<readonly string[]>([]);

  return {
    chosen,
    choose: (personId: string, isChosen: boolean) => {
      setChosen((before) => {
        const rest = before.filter((id) => id !== personId);
        return isChosen && rest.length < MOST ? [...rest, personId] : rest;
      });
    },
    give: async () => {
      const personIds = [...chosen];
      if (personIds.length === 0) return { outcome: 'busy' } as const;
      const sent = await careful.send({
        key: personIds.join(' '),
        change: async () => give.mutateAsync({ courseId, personIds }),
        // Giving again does no harm, so it is enough to look among the newest.
        arrived: async () => {
          const found = await queries.infiniteQuery({ ...courses.students(courseId, ''), staleTime: 0 });
          const has = new Set(found.pages.flatMap((page) => page.courseStudents.nodes.map(({ id }) => id)));
          return personIds.every((id) => has.has(id));
        },
      });
      if (sent.outcome === 'saved') setChosen((before) => before.filter((id) => !personIds.includes(id)));
      return sent;
    },
    isFull: chosen.length >= MOST,
    isPending: careful.isPending,
    trouble: careful.trouble,
  };
}
