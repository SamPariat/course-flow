'use client';

import { useForm, useSelector } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/shared/api/api-error';
import { type FieldProblems, Problems } from '@/shared/api/problems';
import type { CourseVisibility, CreateCourseInput } from '@/shared/graphql/documents.gen';
import { CreateCourseInputSchema, NewSubjectInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import { useCarefulSend } from './use-careful-send';

interface Typed {
  name: string;
  colour: string;
  visibility: CourseVisibility;
  /** Empty for a new subject. */
  subjectId: string;
  subjectName: string;
  subjectShort: string;
}

const START: Typed = {
  name: '',
  colour: '#338ced',
  visibility: 'ASSIGNED',
  subjectId: '',
  subjectName: '',
  subjectShort: '',
};

function inputOf(typed: Typed): CreateCourseInput {
  const { name, colour, visibility, subjectId } = typed;
  const course = { name: name.trim(), colour, visibility };
  return subjectId === ''
    ? { ...course, newSubject: { name: typed.subjectName.trim(), short: typed.subjectShort.trim() } }
    : { ...course, subjectId };
}

/** The form's names for what was found wrong with the new subject's `name` and `short`. */
function ofSubject(found: FieldProblems | undefined): FieldProblems {
  return {
    ...(found?.['name'] !== undefined && { subjectName: found['name'] }),
    ...(found?.['short'] !== undefined && { subjectShort: found['short'] }),
  };
}

function wrongWith(input: CreateCourseInput): FieldProblems | undefined {
  const { newSubject, ...course } = input;
  const subject =
    newSubject === undefined || newSubject === null ? undefined : Problems.ofInput(NewSubjectInputSchema, newSubject);
  const found = { ...Problems.ofInput(CreateCourseInputSchema, course), ...ofSubject(subject) };
  return Object.keys(found).length === 0 ? undefined : found;
}

function refusedFields(error: unknown, isNewSubject: boolean): FieldProblems | undefined {
  if (!(error instanceof ApiError)) return undefined;
  // The only thing a new course can clash with is the new subject's short code.
  if (isNewSubject && error.code === 'CONFLICT') return { subjectShort: 'field.taken' };
  const isOfTheSubject = error.fields.some(({ field }) => field.includes('newSubject'));
  const found = Problems.ofFields(error, ['name', 'short', 'colour', 'visibility', 'subjectId']);
  return isOfTheSubject ? ofSubject(found) : found;
}

/** The owner's new course, with a subject that exists or a new one. */
export function useNewCourse(onMade: (courseId: string) => void) {
  const { courses } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const create = useMutation(courses.create());
  /** The course that was made. Kept here: after a lost answer, a later submit may be the one that finds it. */
  const madeRef = useRef<string>(undefined);
  /** The course of a first try that arrived after all, while the form has been changed since. */
  const [earlierId, setEarlierId] = useState<string>();
  /** Whether the form is still on the screen: an answer that comes after it was left moves nobody. */
  const isHereRef = useRef(false);
  useEffect(() => {
    isHereRef.current = true;
    return () => {
      isHereRef.current = false;
    };
  }, []);

  const fetchCourses = async () => queries.query({ ...courses.managed(), staleTime: 0 });

  const form = useForm({
    defaultValues: START,
    validators: {
      onSubmit: ({ value }) => Problems.onForm(wrongWith(inputOf(value))),
      onSubmitAsync: async ({ value }) => {
        const input = inputOf(value);
        const known = queries.getQueryData(courses.managed().queryKey)?.managedCourses ?? [];
        const before = new Set(known.map(({ id }) => id));
        const sent = await careful.send({
          key: JSON.stringify(input),
          isForm: true,
          change: async () => {
            const { createCourse } = await create.mutateAsync({ input });
            madeRef.current = createCourse.id;
          },
          arrived: async () => {
            const { managedCourses } = await fetchCourses();
            madeRef.current = managedCourses.find(({ id, name }) => !before.has(id) && name === input.name)?.id;
            return madeRef.current !== undefined;
          },
        });
        setEarlierId(sent.outcome === 'earlier' ? madeRef.current : undefined);
        if (madeRef.current !== undefined && sent.outcome === 'saved' && isHereRef.current) onMade(madeRef.current);
        return sent.outcome === 'refused'
          ? Problems.onForm(refusedFields(sent.error, input.newSubject !== undefined))
          : undefined;
      },
    },
  });

  /** Something was written. The choices alone are quickly made again. */
  const isUnsaved = useSelector(form.store, ({ values }) =>
    [values.name, values.subjectName, values.subjectShort].some((typed) => typed.trim() !== ''),
  );

  return { form, earlierId, isUnsaved, isPending: careful.isPending, trouble: careful.trouble };
}
