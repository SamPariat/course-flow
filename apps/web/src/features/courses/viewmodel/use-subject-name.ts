'use client';

// cspell:words dont -- TanStack Form's own option name.

import { useForm, useSelector } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ApiError } from '@/shared/api/api-error';
import { type FieldProblems, Problems } from '@/shared/api/problems';
import { NewSubjectInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import { useCarefulSend } from './use-careful-send';
import { useFollow } from './use-follow';

interface Subject {
  readonly id: string;
  readonly name: string;
  readonly short: string;
}

const trimmed = ({ name, short }: { name: string; short: string }) => ({ name: name.trim(), short: short.trim() });

/** The only thing a subject can clash with is another's short code. */
const refused = (error: unknown): FieldProblems | undefined =>
  error instanceof ApiError && error.code === 'CONFLICT'
    ? { short: 'field.taken' }
    : Problems.ofFields(error, ['name', 'short']);

/** Puts a subject's name and short code right. */
export function useSubjectName(subject: Subject) {
  const { courses } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const update = useMutation(courses.updateSubject());
  const [isSaved, setIsSaved] = useState(false);
  const saved = { name: subject.name, short: subject.short };

  const form = useForm({
    defaultValues: saved,
    validators: {
      onSubmit: ({ value }) => Problems.onForm(Problems.ofInput(NewSubjectInputSchema, trimmed(value))),
      onSubmitAsync: async ({ value }) => {
        const input = trimmed(value);
        if (input.name === saved.name && input.short === saved.short) return;
        const sent = await careful.send({
          key: JSON.stringify(input),
          isForm: true,
          change: async () => update.mutateAsync({ id: subject.id, input }),
          arrived: async () => {
            const { subjects } = await queries.query({ ...courses.subjects(), staleTime: 0 });
            const now = subjects.find(({ id }) => id === subject.id);
            return now?.name === input.name && now.short === input.short;
          },
        });
        setIsSaved(sent.outcome === 'saved');
        return sent.outcome === 'refused' ? Problems.onForm(refused(sent.error)) : undefined;
      },
    },
  });

  useFollow(
    saved,
    () => form.state.values,
    (field, value) => {
      form.setFieldValue(field, value, { dontUpdateMeta: true });
    },
  );

  const isUnsaved = useSelector(form.store, ({ values }) => {
    const { name, short } = trimmed(values);
    return name !== saved.name || short !== saved.short;
  });

  return { form, isUnsaved, isPending: careful.isPending, isSaved, trouble: careful.trouble };
}
