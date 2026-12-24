// Generated from contracts/graphql by `mise run gen`. Do not edit.
// The message of every check is a key under `errors` in the message files.
import { z } from '../config/zod';

/** Lengths are counted in characters, as the API counts them. */
const isAtLeast = (most: number) => (text: string) => [...text].length >= most;
const isAtMost = (most: number) => (text: string) => [...text].length <= most;
const isTimeZone = (name: string) => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
};

export const InvitePersonInputSchema = z.object({
  email: z.email({ error: 'field.email' }).refine(isAtMost(254), { error: 'field.tooLong' }),
  displayName: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(40), { error: 'field.tooLong' }).nullish(),
  courseIds: z.array(z.string({ error: 'field.required' }), { error: 'field.invalid' }).optional(),
});

export const CreateClassLinkInputSchema = z.object({
  label: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(80), { error: 'field.tooLong' }),
  maxUses: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }).max(500, { error: 'field.tooBig' }),
  validDays: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }).max(90, { error: 'field.tooBig' }),
  courseIds: z.array(z.string({ error: 'field.required' }), { error: 'field.invalid' }).optional(),
});

export const UpdateProfileInputSchema = z.object({
  displayName: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(40), { error: 'field.tooLong' }).nullish(),
  timeZone: z.string({ error: 'field.required' }).refine(isAtMost(64), { error: 'field.tooLong' }).refine(isTimeZone, { error: 'field.timeZone' }).nullish(),
  dayEndsHour: z.int({ error: 'field.required' }).min(0, { error: 'field.tooSmall' }).max(6, { error: 'field.tooBig' }).nullish(),
});

export const PeopleArgsSchema = z.object({
  search: z.string({ error: 'field.required' }).refine(isAtMost(100), { error: 'field.tooLong' }).nullish(),
  first: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }).max(100, { error: 'field.tooBig' }).optional(),
  after: z.string({ error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }).nullish(),
});

export const PreviewPeopleUploadArgsSchema = z.object({
  csv: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200000), { error: 'field.tooLong' }),
});

export const UpdateProfileArgsSchema = z.object({
  input: UpdateProfileInputSchema,
});

export const SetFeatureFlagArgsSchema = z.object({
  name: z.enum(['AI_GRADING', 'GROUP_TESTS', 'MOCK_TESTS', 'EXAM_RESCUE', 'BOOK_QUESTIONS', 'SPEED_EXTENSION', 'OFFLINE_TICKS', 'OPEN_CLASS_LINKS', 'COURSE_MATERIAL'], { error: 'field.required' }),
  enabled: z.boolean({ error: 'field.required' }),
});

export const SetFeatureFlagExceptionArgsSchema = z.object({
  name: z.enum(['AI_GRADING', 'GROUP_TESTS', 'MOCK_TESTS', 'EXAM_RESCUE', 'BOOK_QUESTIONS', 'SPEED_EXTENSION', 'OFFLINE_TICKS', 'OPEN_CLASS_LINKS', 'COURSE_MATERIAL'], { error: 'field.required' }),
  personId: z.uuid({ error: 'field.invalid' }),
  enabled: z.boolean({ error: 'field.required' }),
});

export const RemoveFeatureFlagExceptionArgsSchema = z.object({
  name: z.enum(['AI_GRADING', 'GROUP_TESTS', 'MOCK_TESTS', 'EXAM_RESCUE', 'BOOK_QUESTIONS', 'SPEED_EXTENSION', 'OFFLINE_TICKS', 'OPEN_CLASS_LINKS', 'COURSE_MATERIAL'], { error: 'field.required' }),
  personId: z.uuid({ error: 'field.invalid' }),
});

export const InvitePeopleArgsSchema = z.object({
  people: z.array(InvitePersonInputSchema, { error: 'field.invalid' }),
});

export const CreateClassLinkArgsSchema = z.object({
  input: CreateClassLinkInputSchema,
});

export const RevokeInviteArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const CreateSignInLinkArgsSchema = z.object({
  personId: z.uuid({ error: 'field.invalid' }),
});

export const SuspendPersonArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const RestorePersonArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const SignOutPersonArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const RemovePersonArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});
