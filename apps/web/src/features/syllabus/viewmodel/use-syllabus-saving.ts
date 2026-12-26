'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { useContainer } from '@/shared/providers/container-context';

import type { Sending } from '../model/change-queue';

import type { Change } from './syllabus-types';

/** Changing the syllabus by hand: in order, each on top of the one before. */
export function useSyllabusSaving(subjectId: string) {
  const { syllabi, syllabusDesk } = useContainer();
  const queries = useQueryClient();
  const { mutateAsync } = useMutation(syllabi.change());
  const queue = syllabusDesk.of(subjectId);
  const state = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);
  const { queryKey } = syllabi.read(subjectId);

  const sending = useMemo<Sending>(
    () => ({
      send: async (baseVersion, change) => {
        const { changeSyllabus } = await mutateAsync({ subjectId, baseVersion, change });
        return changeSyllabus.version;
      },
      present: async () => {
        const { syllabus } = await queries.query({ ...syllabi.read(subjectId), staleTime: 0, retry: false });
        return syllabus;
      },
    }),
    [subjectId, syllabi, queries, mutateAsync],
  );

  /** Stays the same, so that a long list of fields is not drawn again for every change. */
  const willSave = useCallback(
    async (change: Change, isOutdated = false) => {
      // Typed over words that somebody else has changed since: it would undo theirs without a sign.
      if (isOutdated) return queue.hold(change);
      const shown = queries.getQueryData(syllabi.read(subjectId).queryKey)?.syllabus?.version ?? 0;
      return queue.push(change, shown, sending);
    },
    [queue, queries, syllabi, subjectId, sending],
  );

  return {
    ...state,
    save: willSave,
    retry: () => {
      queue.retry();
    },
    /** Shows what there is now, and keeps the words that were not saved so that they can be typed again. */
    load: () => {
      void queries.invalidateQueries({ queryKey });
      queue.setAside();
    },
    /** Forgets what was not saved. */
    discard: () => {
      void queries.invalidateQueries({ queryKey });
      queue.discard();
    },
    dismiss: () => {
      queue.dismiss();
    },
  };
}
