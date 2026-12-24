'use client';

import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { UpdateProfileInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import { useSession } from './use-session';

const FIELDS = ['displayName', 'timeZone', 'dayEndsHour'] as const;

interface Profile {
  displayName: string;
  timeZone: string;
  dayEndsHour: number;
}

const input = (value: Profile): Profile => ({ ...value, displayName: value.displayName.trim() });

/** Only what differs from `saved`: whatever else was changed elsewhere since is then left as it is. */
function changesOf(value: Profile, saved: Profile | undefined): Partial<Profile> {
  const now = input(value);
  return Object.fromEntries(
    FIELDS.filter((field) => now[field] !== saved?.[field]).map((field) => [field, now[field]]),
  );
}

/** The person's own name, time zone and the hour their day ends. */
export function useProfile() {
  const { viewer: repository, page } = useContainer();
  const { viewer } = useSession();
  // One after another, so an earlier change cannot arrive last and undo a later one.
  const update = useMutation({ ...repository.updateProfile(), scope: { id: 'profile' } });
  const current =
    viewer === undefined
      ? undefined
      : {
          displayName: viewer.displayName,
          timeZone: viewer.timeZone,
          dayEndsHour: viewer.dayEndsHour,
        };
  /** What the account holds as far as this form knows: only what was read, or answered to a change. */
  const savedRef = useRef<Profile>(current);
  /** The changes sent and not yet known to be saved. Kept until the last request has ended, however each one went. */
  const underWayRef = useRef<Partial<Profile>>({});
  const requestsRef = useRef(0);
  const [isSaving, setIsSaving] = useState(false);
  // The mutation only shows how its latest run went: an earlier one's failure is held here.
  const [failure, setFailure] = useState<Error | null>(null);

  /** What differs from both the account and what is on its way there. */
  const unsent = (value: Profile) => {
    const saved = savedRef.current;
    return changesOf(value, saved === undefined ? undefined : { ...saved, ...underWayRef.current });
  };

  const send = async (changes: Partial<Profile>) => {
    // With nothing under way, the failures before are old news: what they left unsaved is part of this change.
    if (requestsRef.current === 0) setFailure(null);
    underWayRef.current = { ...underWayRef.current, ...changes };
    requestsRef.current += 1;
    setIsSaving(true);
    try {
      await update.mutateAsync({ input: changes });
      if (savedRef.current !== undefined) savedRef.current = { ...savedRef.current, ...changes };
    } catch (error) {
      if (error instanceof Error) setFailure((first) => first ?? error);
      throw error;
    } finally {
      requestsRef.current -= 1;
      if (requestsRef.current === 0) {
        underWayRef.current = {};
        setIsSaving(false);
      }
    }
  };

  const form = useForm({
    defaultValues: current ?? { displayName: '', timeZone: '', dayEndsHour: 0 },
    validators: {
      onSubmit: ({ value }) => Problems.onForm(Problems.ofInput(UpdateProfileInputSchema, input(value))),
      onSubmitAsync: async ({ value }) => {
        try {
          await send(unsent(value));
          return;
        } catch (error) {
          const fields = Problems.ofFields(error, [...FIELDS]);
          return Problems.onForm(fields);
        }
      },
    },
  });

  // cspell:ignore dont -- the form library's own name for the option.
  // The account was read again: a field nobody touched takes the new value, and is then no change of this person's.
  const { displayName, timeZone, dayEndsHour } = current ?? {};
  useEffect(() => {
    if (displayName === undefined || timeZone === undefined || dayEndsHour === undefined) return;
    const read = { displayName, timeZone, dayEndsHour };
    const before = savedRef.current;
    savedRef.current = read;
    for (const field of FIELDS) {
      // A change under way is newer than what was read, which may have been asked before it arrived.
      if (underWayRef.current[field] === undefined && form.state.values[field] === before?.[field]) {
        form.setFieldValue(field, read[field], { dontUpdateMeta: true });
      }
    }
  }, [displayName, timeZone, dayEndsHour, form]);

  const save = () => {
    if (viewer === undefined || Object.keys(unsent(form.state.values)).length === 0) return;
    void form.handleSubmit();
  };

  // The browser's own first: it is the one most likely meant. The saved one is always there to be shown.
  const own = [page.timeZone(), ...(viewer === undefined ? [] : [viewer.timeZone])];
  const timeZones = [...new Set([...own, ...Intl.supportedValuesOf('timeZone')])];

  return {
    viewer,
    form,
    save,
    timeZones,
    isSaving,
    isSaved: update.isSuccess && !isSaving && failure === null,
    errorCode: Problems.codeOfFailure(failure),
  };
}
