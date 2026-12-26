'use client';

// cspell:words dont -- TanStack Form's own option name.

import { useForm, useSelector } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import type { UpdateCourseInput } from '@/shared/graphql/documents.gen';
import { UpdateCourseInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import { useCarefulSend } from './use-careful-send';
import { useFollow } from './use-follow';
import type { ManagedCourse } from './use-managed-courses';

const FIELDS = ['name', 'colour', 'visibility', 'subjectId'] as const;

/** Changes a course. Only what was changed is sent. */
export function useCourseDetails(course: ManagedCourse) {
  const { courses } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const update = useMutation(courses.update());
  const [isSaved, setIsSaved] = useState(false);

  const saved: Record<(typeof FIELDS)[number], string> = {
    name: course.name,
    colour: course.colour,
    visibility: course.visibility,
    subjectId: course.subject.id,
  };

  const changesOf = (value: typeof saved): UpdateCourseInput => {
    const typed = { ...value, name: value.name.trim() };
    const changed = Object.fromEntries(
      FIELDS.filter((field) => typed[field] !== saved[field]).map((f) => [f, typed[f]]),
    );
    return UpdateCourseInputSchema.parse(changed);
  };

  const fetchCourse = async () => {
    const { managedCourses } = await queries.query({ ...courses.managed(), staleTime: 0 });
    return managedCourses.find(({ id }) => id === course.id);
  };

  const form = useForm({
    defaultValues: saved,
    validators: {
      onSubmit: ({ value }) =>
        Problems.onForm(Problems.ofInput(UpdateCourseInputSchema, { ...value, name: value.name.trim() })),
      onSubmitAsync: async ({ value }) => {
        const input = changesOf(value);
        if (Object.keys(input).length === 0) return;
        const sent = await careful.send({
          key: JSON.stringify(input),
          isForm: true,
          change: async () => update.mutateAsync({ id: course.id, input }),
          arrived: async () => {
            const now = await fetchCourse();
            if (now === undefined) return false;
            const present: Record<string, string> = {
              name: now.name,
              colour: now.colour,
              visibility: now.visibility,
              subjectId: now.subject.id,
            };
            return Object.entries(input).every(([field, typed]) => present[field] === typed);
          },
        });
        setIsSaved(sent.outcome === 'saved');
        return sent.outcome === 'refused' ? Problems.onForm(Problems.ofFields(sent.error, [...FIELDS])) : undefined;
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

  const isUnsaved = useSelector(form.store, ({ values }) =>
    FIELDS.some((field) => values[field].trim() !== saved[field]),
  );

  return { form, isUnsaved, isPending: careful.isPending, isSaved, trouble: careful.trouble };
}
