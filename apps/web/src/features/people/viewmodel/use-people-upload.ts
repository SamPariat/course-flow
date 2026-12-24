'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { ApiError } from '@/shared/api/api-error';
import { type FieldKey, Problems } from '@/shared/api/problems';
import { PreviewPeopleUploadArgsSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

/** What can be wrong with the file as a whole, by the rule the API names on `csv`. */
function refusalOf(error: unknown): 'noEmail' | 'tooMany' | undefined {
  const rule = error instanceof ApiError ? error.fields.find(({ field }) => field === 'csv')?.rule : undefined;
  if (rule === 'max') return 'tooMany';
  return rule === 'format' ? 'noEmail' : undefined;
}

/** A CSV of people: what each line would do, then inviting the lines that are right. */
export function usePeopleUpload() {
  const { people, newLinks, gate } = useContainer();
  const [csv, setCsv] = useState<string>();
  const [fileError, setFileError] = useState<FieldKey>();
  const [isUnreadable, setIsUnreadable] = useState(false);
  const queries = useQueryClient();
  /** Which choice is the latest: a file read slowly must not take the place of one chosen after it. */
  const choiceRef = useRef(0);
  const preview = useQuery({
    ...people.preview(csv ?? ''),
    ...(csv === undefined && { enabled: false }),
    gcTime: 0,
  });
  const invite = useMutation({
    ...people.invite(),
    gcTime: 0,
    // Answered only after the list was read again, by when somebody else may be here: the links are not theirs.
    onMutate: () => ({ askedIn: gate.generation }),
    onSuccess: ({ invitePeople }, _variables, { askedIn }) => {
      if (askedIn === gate.generation) newLinks.addInvites(invitePeople);
    },
  });

  const rows = csv === undefined ? undefined : preview.data?.previewPeopleUpload;
  const ready = rows?.filter((row) => row.problems.length === 0) ?? [];

  const forget = () => {
    choiceRef.current += 1;
    invite.reset();
    setFileError(undefined);
    setIsUnreadable(false);
    setCsv(undefined);
  };

  const read = async (file: File) => {
    forget();
    const choice = choiceRef.current;
    let text: string;
    try {
      text = await file.text();
    } catch {
      // Changed, moved or taken away since it was chosen.
      if (choice === choiceRef.current) setIsUnreadable(true);
      return;
    }
    if (choice !== choiceRef.current) return;
    const problem = Problems.ofInput(PreviewPeopleUploadArgsSchema, { csv: text })?.['csv'];
    setFileError(problem);
    if (problem !== undefined) return;
    // Asked afresh, also for text that was asked about before and failed.
    queries.removeQueries({ queryKey: people.preview(text).queryKey, exact: true });
    setCsv(text);
  };

  return {
    /** Saves nothing. */
    choose: read,
    isUnreadable,
    fileError,
    refusal: refusalOf(preview.error),
    rows,
    /** Reads the file again. Only when that could help: a refused file would be refused again. */
    retry:
      preview.error === null || preview.error.code === 'INVALID_INPUT'
        ? undefined
        : () => {
            void preview.refetch();
          },
    isReading: csv !== undefined && preview.isPending,
    readyCount: ready.length,
    inviteAll: () => {
      if (ready.length === 0) return;
      invite.mutate({
        people: ready.map(({ email, displayName, courses }) => ({
          email,
          ...(displayName !== null && { displayName }),
          courseIds: courses.map(({ id }) => id),
        })),
      });
    },
    isInviting: invite.isPending,
    hasInvited: invite.isSuccess,
    clear: forget,
    errorCode: Problems.codeOfFailure(invite.error ?? preview.error),
  };
}
