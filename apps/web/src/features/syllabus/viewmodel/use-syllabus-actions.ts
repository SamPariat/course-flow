'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { LostAnswer } from '@/shared/api/lost-answer';
import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';

/** Removing the syllabus, and merging the topics it lists twice. Each is one change on the version that is shown. */
export function useSyllabusActions(subjectId: string) {
  const { syllabi } = useContainer();
  const queries = useQueryClient();
  const remove = useMutation(syllabi.remove());
  const merge = useMutation(syllabi.merge());
  const undo = useMutation(syllabi.undoMerge());
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  /** Answers with what the change gave, or why it failed. Nothing of both when the page gave it up. */
  const run = async <Result>(change: () => Promise<Result>) => {
    setIsBusy(true);
    setFailure(null);
    try {
      return { result: await change(), errorCode: undefined };
    } catch (error) {
      // A lost answer says nothing: what there is now is asked for before anything can be tried again.
      if (new LostAnswer(error).isPossible) {
        await queries.refetchQueries({ queryKey: syllabi.read(subjectId).queryKey });
      }
      if (Problems.isCancelled(error)) return { result: undefined, errorCode: undefined };
      setFailure(error);
      return { result: undefined, errorCode: Problems.codeOf(error) };
    } finally {
      setIsBusy(false);
    }
  };

  return {
    isBusy,
    errorCode: failure === null ? undefined : Problems.codeOf(failure),
    /** Answers whether it was removed. */
    remove: async (baseVersion: number) => {
      const done = await run(async () => remove.mutateAsync({ subjectId, baseVersion }));
      return done.result !== undefined;
    },
    /** Answers with the version the merge gave, which is what undoing it takes. */
    merge: async (baseVersion: number) => {
      const done = await run(async () => merge.mutateAsync({ subjectId, baseVersion }));
      return { version: done.result?.mergeRepeatedTopics.version };
    },
    undo: async (baseVersion: number) => run(async () => undo.mutateAsync({ subjectId, baseVersion })),
  };
}
