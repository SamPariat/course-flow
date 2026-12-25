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
const isColour = (text: string) => /^#[\da-f]{6}$/i.test(text);
/** Printable ASCII, https, a host, and no name or password in it. */
const isHttpsUrl = (text: string) =>
  /^[!-~]+$/.test(text) && /^https:\/\/[^/?#@\\]+(?:[/?#]|$)/i.test(text) && URL.canParse(text);

export const NewSubjectInputSchema = z.object({
  name: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(80), { error: 'field.tooLong' }),
  short: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(10), { error: 'field.tooLong' }),
});

export const CreateCourseInputSchema = z.object({
  name: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }),
  colour: z.string({ error: 'field.required' }).refine(isColour, { error: 'field.colour' }),
  visibility: z.enum(['EVERYONE', 'ASSIGNED'], { error: 'field.required' }).optional(),
  subjectId: z.string({ error: 'field.required' }).nullish(),
  newSubject: NewSubjectInputSchema.nullish(),
});

export const UpdateCourseInputSchema = z.object({
  name: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }).nullish(),
  colour: z.string({ error: 'field.required' }).refine(isColour, { error: 'field.colour' }).nullish(),
  visibility: z.enum(['EVERYONE', 'ASSIGNED'], { error: 'field.required' }).nullish(),
  subjectId: z.string({ error: 'field.required' }).nullish(),
});

export const CourseEditorInputSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
  personId: z.uuid({ error: 'field.invalid' }),
  material: z.boolean({ error: 'field.required' }),
  tests: z.boolean({ error: 'field.required' }),
  grades: z.boolean({ error: 'field.required' }),
});

export const AddMaterialInputSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
  kind: z.enum(['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE'], { error: 'field.required' }),
  title: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }),
  url: z.string({ error: 'field.required' }).refine(isAtMost(2000), { error: 'field.tooLong' }).refine(isHttpsUrl, { error: 'field.httpsUrl' }).nullish(),
  markdown: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(100000), { error: 'field.tooLong' }).nullish(),
});

export const UpdateMaterialInputSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
  baseVersion: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }),
  kind: z.enum(['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE'], { error: 'field.required' }).nullish(),
  title: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }).nullish(),
  url: z.string({ error: 'field.required' }).refine(isAtMost(2000), { error: 'field.tooLong' }).refine(isHttpsUrl, { error: 'field.httpsUrl' }).nullish(),
  markdown: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(100000), { error: 'field.tooLong' }).nullish(),
});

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

export const ImportSyllabusInputSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
  baseVersion: z.int({ error: 'field.required' }).min(0, { error: 'field.tooSmall' }),
  receivedId: z.string({ error: 'field.required' }).nullish(),
  text: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200000), { error: 'field.tooLong' }).nullish(),
  mode: z.enum(['AUTO', 'LINES', 'PARAGRAPH', 'JSON'], { error: 'field.required' }).optional(),
  label: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }).nullish(),
  fileName: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(255), { error: 'field.tooLong' }).nullish(),
});

export const AddUnitInputSchema = z.object({
  label: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(100), { error: 'field.tooLong' }),
  title: z.string({ error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }).optional(),
});

export const UpdateUnitInputSchema = z.object({
  id: z.string({ error: 'field.required' }),
  label: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(100), { error: 'field.tooLong' }).nullish(),
  title: z.string({ error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }).nullish(),
  hours: z.string({ error: 'field.required' }).refine(isAtMost(50), { error: 'field.tooLong' }).nullish(),
});

export const MoveInputSchema = z.object({
  id: z.string({ error: 'field.required' }),
  direction: z.enum(['UP', 'DOWN'], { error: 'field.required' }),
});

export const AddTopicInputSchema = z.object({
  unitId: z.string({ error: 'field.required' }),
  title: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }),
  group: z.string({ error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }).nullish(),
});

export const UpdateTopicInputSchema = z.object({
  id: z.string({ error: 'field.required' }),
  title: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }).nullish(),
  number: z.string({ error: 'field.required' }).refine(isAtMost(50), { error: 'field.tooLong' }).nullish(),
  group: z.string({ error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }).nullish(),
});

export const MoveTopicToUnitInputSchema = z.object({
  id: z.string({ error: 'field.required' }),
  unitId: z.string({ error: 'field.required' }),
});

export const AddSubtopicInputSchema = z.object({
  topicId: z.string({ error: 'field.required' }),
  title: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }),
});

export const UpdateSubtopicInputSchema = z.object({
  id: z.string({ error: 'field.required' }),
  title: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(500), { error: 'field.tooLong' }),
});

export const SyllabusChangeInputSchema = z.object({
  addUnit: AddUnitInputSchema.nullish(),
  updateUnit: UpdateUnitInputSchema.nullish(),
  deleteUnit: z.string({ error: 'field.required' }).nullish(),
  moveUnit: MoveInputSchema.nullish(),
  addTopic: AddTopicInputSchema.nullish(),
  updateTopic: UpdateTopicInputSchema.nullish(),
  deleteTopic: z.string({ error: 'field.required' }).nullish(),
  moveTopic: MoveInputSchema.nullish(),
  moveTopicToUnit: MoveTopicToUnitInputSchema.nullish(),
  addSubtopic: AddSubtopicInputSchema.nullish(),
  updateSubtopic: UpdateSubtopicInputSchema.nullish(),
  deleteSubtopic: z.string({ error: 'field.required' }).nullish(),
  moveSubtopic: MoveInputSchema.nullish(),
});

export const UpdateProfileInputSchema = z.object({
  displayName: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(40), { error: 'field.tooLong' }).nullish(),
  timeZone: z.string({ error: 'field.required' }).refine(isAtMost(64), { error: 'field.tooLong' }).refine(isTimeZone, { error: 'field.timeZone' }).nullish(),
  dayEndsHour: z.int({ error: 'field.required' }).min(0, { error: 'field.tooSmall' }).max(6, { error: 'field.tooBig' }).nullish(),
});

export const CourseArgsSchema = z.object({
  id: z.string({ error: 'field.required' }),
});

export const CourseStudentsArgsSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
  search: z.string({ error: 'field.required' }).refine(isAtMost(100), { error: 'field.tooLong' }).nullish(),
  first: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }).max(100, { error: 'field.tooBig' }).optional(),
  after: z.string({ error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }).nullish(),
});

export const CourseEditorsArgsSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
});

export const CourseMaterialArgsSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
  deleted: z.boolean({ error: 'field.required' }).optional(),
});

export const MaterialItemArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const LibraryMaterialArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const PeopleArgsSchema = z.object({
  search: z.string({ error: 'field.required' }).refine(isAtMost(100), { error: 'field.tooLong' }).nullish(),
  first: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }).max(100, { error: 'field.tooBig' }).optional(),
  after: z.string({ error: 'field.required' }).refine(isAtMost(200), { error: 'field.tooLong' }).nullish(),
});

export const PreviewPeopleUploadArgsSchema = z.object({
  csv: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200000), { error: 'field.tooLong' }),
});

export const SyllabusArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
});

export const ReceivedSyllabiArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
});

export const PreviewSyllabusArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
  text: z.string({ error: 'field.required' }).refine(isAtLeast(1), { error: 'field.required' }).refine(isAtMost(200000), { error: 'field.tooLong' }),
  mode: z.enum(['AUTO', 'LINES', 'PARAGRAPH', 'JSON'], { error: 'field.required' }).optional(),
});

export const UpdateProfileArgsSchema = z.object({
  input: UpdateProfileInputSchema,
});

export const CreateCourseArgsSchema = z.object({
  input: CreateCourseInputSchema,
});

export const UpdateCourseArgsSchema = z.object({
  id: z.string({ error: 'field.required' }),
  input: UpdateCourseInputSchema,
});

export const UpdateSubjectArgsSchema = z.object({
  id: z.string({ error: 'field.required' }),
  input: NewSubjectInputSchema,
});

export const GiveCourseArgsSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
  personIds: z.array(z.uuid({ error: 'field.invalid' }), { error: 'field.invalid' }),
});

export const TakeCourseArgsSchema = z.object({
  courseId: z.string({ error: 'field.required' }),
  personId: z.uuid({ error: 'field.invalid' }),
});

export const SetCourseEditorArgsSchema = z.object({
  input: CourseEditorInputSchema,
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

export const AddMaterialArgsSchema = z.object({
  input: AddMaterialInputSchema,
});

export const UpdateMaterialArgsSchema = z.object({
  input: UpdateMaterialInputSchema,
});

export const SetMaterialPublishedArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
  published: z.boolean({ error: 'field.required' }),
});

export const MoveMaterialArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
  direction: z.enum(['UP', 'DOWN'], { error: 'field.required' }),
});

export const DeleteMaterialArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const RestoreMaterialArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
});

export const SetMaterialStatusArgsSchema = z.object({
  id: z.uuid({ error: 'field.invalid' }),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'], { error: 'field.required' }),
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

export const ImportSyllabusArgsSchema = z.object({
  input: ImportSyllabusInputSchema,
});

export const RemoveSyllabusArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
  baseVersion: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }),
});

export const ChangeSyllabusArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
  baseVersion: z.int({ error: 'field.required' }).min(0, { error: 'field.tooSmall' }),
  change: SyllabusChangeInputSchema,
});

export const MergeRepeatedTopicsArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
  baseVersion: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }),
});

export const UndoMergeArgsSchema = z.object({
  subjectId: z.string({ error: 'field.required' }),
  baseVersion: z.int({ error: 'field.required' }).min(1, { error: 'field.tooSmall' }),
});
