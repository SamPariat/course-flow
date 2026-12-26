// Generated from contracts/graphql and the website's .graphql files by `mise run gen`. Do not edit.
import type { SavedMutation, SavedQuery } from './saved-operation';
import {
  AddMaterialAnswer,
  ChangeSyllabusAnswer,
  CourseEditorsAnswer,
  CourseMaterialAnswer,
  CoursesAnswer,
  CourseStudentsAnswer,
  CreateClassLinkAnswer,
  CreateCourseAnswer,
  CreateSignInLinkAnswer,
  DeleteMaterialAnswer,
  FeatureFlagsAnswer,
  GiveCourseAnswer,
  ImportSyllabusAnswer,
  InvitePeopleAnswer,
  InvitesAnswer,
  LibraryAnswer,
  LibraryNoteAnswer,
  ManagedCoursesAnswer,
  MaterialItemAnswer,
  MergeRepeatedTopicsAnswer,
  MoveMaterialAnswer,
  PeopleAnswer,
  PeopleUploadAnswer,
  PreviewSyllabusAnswer,
  ReceivedSyllabiAnswer,
  RemoveFeatureFlagExceptionAnswer,
  RemovePersonAnswer,
  RemoveSyllabusAnswer,
  RestoreMaterialAnswer,
  RestorePersonAnswer,
  RevokeInviteAnswer,
  SetCourseEditorAnswer,
  SetFeatureFlagAnswer,
  SetFeatureFlagExceptionAnswer,
  SetMaterialPublishedAnswer,
  SetMaterialStatusAnswer,
  SignOutPersonAnswer,
  SubjectsAnswer,
  SuspendPersonAnswer,
  SyllabusAnswer,
  SyllabusSubjectsAnswer,
  TakeCourseAnswer,
  UndoMergeAnswer,
  UpdateCourseAnswer,
  UpdateMaterialAnswer,
  UpdateProfileAnswer,
  UpdateSubjectAnswer,
  ViewerAnswer,
} from './answer-schemas.gen';

/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** A note needs `markdown` and takes no `url`. The other kinds need `url` and take no `markdown`. */
export type AddMaterialInput = {
  courseId: string;
  kind: MaterialKind;
  markdown?: string | null | undefined;
  title: string;
  url?: string | null | undefined;
};

export type AddSubtopicInput = {
  title: string;
  topicId: string;
};

export type AddTopicInput = {
  group?: string | null | undefined;
  title: string;
  unitId: string;
};

export type AddUnitInput = {
  label: string;
  title?: string;
};

export type CourseEditorInput = {
  courseId: string;
  grades: boolean;
  material: boolean;
  personId: string;
  tests: boolean;
};

export type CourseVisibility =
  /** Only the people the course was given to, and its editors. */
  | 'ASSIGNED'
  /** Everyone who is signed in. */
  | 'EVERYONE';

export type CreateClassLinkInput = {
  courseIds?: Array<string>;
  label: string;
  maxUses: number;
  validDays: number;
};

/** Exactly one of `subjectId` and `newSubject`: neither is refused with `required` on `subjectId`, both with `unique`. */
export type CreateCourseInput = {
  colour: string;
  name: string;
  newSubject?: NewSubjectInput | null | undefined;
  subjectId?: string | null | undefined;
  visibility?: CourseVisibility;
};

export type FeatureName =
  | 'AI_GRADING'
  | 'BOOK_QUESTIONS'
  | 'COURSE_MATERIAL'
  | 'EXAM_RESCUE'
  | 'GROUP_TESTS'
  | 'MOCK_TESTS'
  | 'OFFLINE_TICKS'
  | 'OPEN_CLASS_LINKS'
  | 'SPEED_EXTENSION';

/** Text, or one of the received documents. `receivedId` without `text`, or `text` without `receivedId`. */
export type ImportSyllabusInput = {
  /** The version it replaces, and 0 when there is none. */
  baseVersion: number;
  /** Set when the text was read from a file. */
  fileName?: string | null | undefined;
  /** What to call it. Leave it out for none. */
  label?: string | null | undefined;
  mode?: SyllabusMode;
  receivedId?: string | null | undefined;
  subjectId: string;
  /** At most 200,000 characters. */
  text?: string | null | undefined;
};

export type InviteKind =
  /** For a group chat. Each person types their own address, which nobody has confirmed. */
  | 'CLASS'
  /** For one e-mail address, usable once. */
  | 'PERSONAL';

export type InvitePersonInput = {
  courseIds?: Array<string>;
  displayName?: string | null | undefined;
  email: string;
};

export type InviteState =
  | 'EXPIRED'
  | 'OPEN'
  | 'REVOKED'
  | 'USED';

export type MaterialKind =
  | 'IMAGE'
  /** Markdown, written here or read from a file. */
  | 'NOTE'
  | 'PAGE'
  /** The rest are links, named by what is behind them. */
  | 'PDF'
  | 'SLIDES';

export type MoveDirection =
  | 'DOWN'
  | 'UP';

/** One place up or down. At the end of the list it stays where it is. */
export type MoveInput = {
  direction: MoveDirection;
  id: string;
};

/** To the end of another unit. It keeps its id, so everything attached to it stays. */
export type MoveTopicToUnitInput = {
  id: string;
  unitId: string;
};

export type NewSubjectInput = {
  name: string;
  short: string;
};

export type PeopleUploadProblem =
  | 'ALREADY_JOINED'
  | 'COURSE_UNKNOWN'
  | 'EMAIL_MISSING'
  | 'EMAIL_TWICE'
  | 'EMAIL_WRONG'
  /** For example because a quotation mark is not closed. The rest of the row is then empty. */
  | 'LINE_UNREADABLE'
  | 'NAME_TOO_LONG';

export type PersonStatus =
  | 'ACTIVE'
  | 'SUSPENDED';

export type ProgressStatus =
  | 'COMPLETED'
  | 'IN_PROGRESS'
  | 'NOT_STARTED';

export type ReceivedFormat =
  | 'IMAGE'
  | 'PDF'
  | 'TEXT';

export type Role =
  | 'OWNER'
  | 'STUDENT';

export type SkippedLineReason =
  | 'BEFORE_FIRST_UNIT'
  /** Readings, outcomes or similar: not course content. */
  | 'NOT_CONTENT'
  /** Part of readings, outcomes or similar. */
  | 'PART_OF_NOT_CONTENT';

/** One change by hand. Exactly one field is set, or it is refused with `required` or `unique` on `change`. */
export type SyllabusChangeInput = {
  addSubtopic?: AddSubtopicInput | null | undefined;
  addTopic?: AddTopicInput | null | undefined;
  addUnit?: AddUnitInput | null | undefined;
  deleteSubtopic?: string | null | undefined;
  deleteTopic?: string | null | undefined;
  deleteUnit?: string | null | undefined;
  moveSubtopic?: MoveInput | null | undefined;
  moveTopic?: MoveInput | null | undefined;
  moveTopicToUnit?: MoveTopicToUnitInput | null | undefined;
  moveUnit?: MoveInput | null | undefined;
  updateSubtopic?: UpdateSubtopicInput | null | undefined;
  updateTopic?: UpdateTopicInput | null | undefined;
  updateUnit?: UpdateUnitInput | null | undefined;
};

export type SyllabusDraftProblem =
  | 'JSON_UNREADABLE'
  /** The JSON is not a list of units, and holds none under `units`. */
  | 'JSON_WITHOUT_UNITS'
  /** Over 100 units, 2,000 topics, 10,000 subtopics or 300,000 characters in all its texts together. */
  | 'TOO_LARGE';

export type SyllabusFlagCode =
  /** Somebody's own words about this place, in `text`. Content: never translated. */
  | 'NOTE'
  /** No topics were found under this unit. */
  | 'NO_TOPICS'
  /** The text has no unit headings, so everything was put in one unit. */
  | 'NO_UNIT_HEADINGS';

/** Where a syllabus came from. */
export type SyllabusKind =
  | 'FILE'
  | 'JSON'
  /** Entered by hand. */
  | 'MANUAL'
  | 'PASTED'
  /** One of the documents that came with CourseFlow. */
  | 'RECEIVED';

export type SyllabusMode =
  /** JSON when it starts with a bracket. Otherwise lines or paragraphs, whichever it looks like. */
  | 'AUTO'
  | 'JSON'
  | 'LINES'
  | 'PARAGRAPH';

/** What is left out stays as it is. */
export type UpdateCourseInput = {
  colour?: string | null | undefined;
  name?: string | null | undefined;
  /** Moves the course to another subject. Its students then have that subject. */
  subjectId?: string | null | undefined;
  visibility?: CourseVisibility | null | undefined;
};

/** What is left out stays as it is. A note stays a note, and a link stays a link. */
export type UpdateMaterialInput = {
  baseVersion: number;
  id: string;
  kind?: MaterialKind | null | undefined;
  markdown?: string | null | undefined;
  title?: string | null | undefined;
  url?: string | null | undefined;
};

export type UpdateProfileInput = {
  dayEndsHour?: number | null | undefined;
  displayName?: string | null | undefined;
  timeZone?: string | null | undefined;
};

export type UpdateSubtopicInput = {
  id: string;
  title: string;
};

/** What is left out stays as it is. An empty text takes away `number` or `group`. */
export type UpdateTopicInput = {
  group?: string | null | undefined;
  id: string;
  number?: string | null | undefined;
  title?: string | null | undefined;
};

/** What is left out stays as it is. An empty text takes away `title` or `hours`. */
export type UpdateUnitInput = {
  hours?: string | null | undefined;
  id: string;
  label?: string | null | undefined;
  title?: string | null | undefined;
};

export type LibraryFieldsFragment = { id: string, kind: MaterialKind, title: string, url: string | null, updatedAt: string, status: ProgressStatus, course: { id: string, name: string, colour: string, subject: { id: string, name: string, short: string } } };

export type LibraryQueryVariables = Exact<{ [key: string]: never; }>;


export type LibraryQuery = { library: Array<{ id: string, kind: MaterialKind, title: string, url: string | null, updatedAt: string, status: ProgressStatus, course: { id: string, name: string, colour: string, subject: { id: string, name: string, short: string } } }> };

export type LibraryNoteQueryVariables = Exact<{
  id: string;
}>;


export type LibraryNoteQuery = { libraryMaterial: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, updatedAt: string, status: ProgressStatus, course: { id: string, name: string, colour: string, subject: { id: string, name: string, short: string } } } };

export type SetMaterialStatusMutationVariables = Exact<{
  id: string;
  status: ProgressStatus;
}>;


export type SetMaterialStatusMutation = { setMaterialStatus: { id: string, kind: MaterialKind, title: string, url: string | null, updatedAt: string, status: ProgressStatus, course: { id: string, name: string, colour: string, subject: { id: string, name: string, short: string } } } };

export type ManagedSubjectFieldsFragment = { id: string, name: string, short: string, slot: number };

export type ManagedCourseFieldsFragment = { id: string, name: string, colour: string, visibility: CourseVisibility, subject: { id: string, name: string, short: string, slot: number }, can: { manage: boolean, editMaterial: boolean } };

export type CourseStudentFieldsFragment = { id: string, displayName: string, email: string };

export type ManagedCoursesQueryVariables = Exact<{ [key: string]: never; }>;


export type ManagedCoursesQuery = { managedCourses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility, subject: { id: string, name: string, short: string, slot: number }, can: { manage: boolean, editMaterial: boolean } }> };

export type SubjectsQueryVariables = Exact<{ [key: string]: never; }>;


export type SubjectsQuery = { subjects: Array<{ id: string, name: string, short: string, slot: number }> };

export type CourseStudentsQueryVariables = Exact<{
  courseId: string;
  search?: string | null | undefined;
  first: number;
  after?: string | null | undefined;
}>;


export type CourseStudentsQuery = { courseStudents: { total: number, endCursor: string | null, nodes: Array<{ id: string, displayName: string, email: string }> } };

export type CourseEditorsQueryVariables = Exact<{
  courseId: string;
}>;


export type CourseEditorsQuery = { courseEditors: Array<{ material: boolean, tests: boolean, grades: boolean, person: { id: string, displayName: string, email: string } }> };

export type CreateCourseMutationVariables = Exact<{
  input: CreateCourseInput;
}>;


export type CreateCourseMutation = { createCourse: { id: string, name: string, colour: string, visibility: CourseVisibility, subject: { id: string, name: string, short: string, slot: number }, can: { manage: boolean, editMaterial: boolean } } };

export type UpdateCourseMutationVariables = Exact<{
  id: string;
  input: UpdateCourseInput;
}>;


export type UpdateCourseMutation = { updateCourse: { id: string, name: string, colour: string, visibility: CourseVisibility, subject: { id: string, name: string, short: string, slot: number }, can: { manage: boolean, editMaterial: boolean } } };

export type UpdateSubjectMutationVariables = Exact<{
  id: string;
  input: NewSubjectInput;
}>;


export type UpdateSubjectMutation = { updateSubject: { id: string, name: string, short: string, slot: number } };

export type GiveCourseMutationVariables = Exact<{
  courseId: string;
  personIds: Array<string> | string;
}>;


export type GiveCourseMutation = { giveCourse: { id: string } };

export type TakeCourseMutationVariables = Exact<{
  courseId: string;
  personId: string;
}>;


export type TakeCourseMutation = { takeCourse: { id: string } };

export type SetCourseEditorMutationVariables = Exact<{
  input: CourseEditorInput;
}>;


export type SetCourseEditorMutation = { setCourseEditor: { id: string } };

export type CourseMaterialRowFragment = { id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null };

export type CourseMaterialFieldsFragment = { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null };

export type MaterialItemQueryVariables = Exact<{
  id: string;
}>;


export type MaterialItemQuery = { materialItem: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type CourseMaterialQueryVariables = Exact<{
  courseId: string;
  deleted: boolean;
}>;


export type CourseMaterialQuery = { courseMaterial: Array<{ id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null }> };

export type AddMaterialMutationVariables = Exact<{
  input: AddMaterialInput;
}>;


export type AddMaterialMutation = { addMaterial: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type UpdateMaterialMutationVariables = Exact<{
  input: UpdateMaterialInput;
}>;


export type UpdateMaterialMutation = { updateMaterial: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type SetMaterialPublishedMutationVariables = Exact<{
  id: string;
  published: boolean;
}>;


export type SetMaterialPublishedMutation = { setMaterialPublished: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type MoveMaterialMutationVariables = Exact<{
  id: string;
  direction: MoveDirection;
}>;


export type MoveMaterialMutation = { moveMaterial: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type DeleteMaterialMutationVariables = Exact<{
  id: string;
}>;


export type DeleteMaterialMutation = { deleteMaterial: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type RestoreMaterialMutationVariables = Exact<{
  id: string;
}>;


export type RestoreMaterialMutation = { restoreMaterial: { markdown: string | null, id: string, kind: MaterialKind, title: string, url: string | null, published: boolean, version: number, updatedAt: string, deletedAt: string | null } };

export type FlagFieldsFragment = { name: FeatureName, enabled: boolean, updatedAt: string | null, exceptions: Array<{ enabled: boolean, person: { id: string, displayName: string, email: string } }> };

export type FeatureFlagsQueryVariables = Exact<{ [key: string]: never; }>;


export type FeatureFlagsQuery = { featureFlags: Array<{ name: FeatureName, enabled: boolean, updatedAt: string | null, exceptions: Array<{ enabled: boolean, person: { id: string, displayName: string, email: string } }> }> };

export type SetFeatureFlagMutationVariables = Exact<{
  name: FeatureName;
  enabled: boolean;
}>;


export type SetFeatureFlagMutation = { setFeatureFlag: { name: FeatureName, enabled: boolean, updatedAt: string | null, exceptions: Array<{ enabled: boolean, person: { id: string, displayName: string, email: string } }> } };

export type SetFeatureFlagExceptionMutationVariables = Exact<{
  name: FeatureName;
  personId: string;
  enabled: boolean;
}>;


export type SetFeatureFlagExceptionMutation = { setFeatureFlagException: { name: FeatureName, enabled: boolean, updatedAt: string | null, exceptions: Array<{ enabled: boolean, person: { id: string, displayName: string, email: string } }> } };

export type RemoveFeatureFlagExceptionMutationVariables = Exact<{
  name: FeatureName;
  personId: string;
}>;


export type RemoveFeatureFlagExceptionMutation = { removeFeatureFlagException: { name: FeatureName, enabled: boolean, updatedAt: string | null, exceptions: Array<{ enabled: boolean, person: { id: string, displayName: string, email: string } }> } };

export type CourseFieldsFragment = { id: string, name: string, colour: string, visibility: CourseVisibility };

export type PersonFieldsFragment = { id: string, displayName: string, email: string, role: Role, status: PersonStatus, emailConfirmed: boolean, joinedAt: string, lastSeenAt: string | null, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> };

export type InviteFieldsFragment = { id: string, kind: InviteKind, state: InviteState, email: string | null, displayName: string | null, label: string | null, uses: number, maxUses: number, createdAt: string, expiresAt: string, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> };

export type CoursesQueryVariables = Exact<{ [key: string]: never; }>;


export type CoursesQuery = { courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> };

export type PeopleQueryVariables = Exact<{
  search?: string | null | undefined;
  first: number;
  after?: string | null | undefined;
}>;


export type PeopleQuery = { people: { total: number, endCursor: string | null, nodes: Array<{ id: string, displayName: string, email: string, role: Role, status: PersonStatus, emailConfirmed: boolean, joinedAt: string, lastSeenAt: string | null, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> }> } };

export type InvitesQueryVariables = Exact<{ [key: string]: never; }>;


export type InvitesQuery = { invites: Array<{ id: string, kind: InviteKind, state: InviteState, email: string | null, displayName: string | null, label: string | null, uses: number, maxUses: number, createdAt: string, expiresAt: string, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> }> };

export type PeopleUploadQueryVariables = Exact<{
  csv: string;
}>;


export type PeopleUploadQuery = { previewPeopleUpload: Array<{ line: number, email: string, displayName: string | null, problems: Array<PeopleUploadProblem>, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> }> };

export type InvitePeopleMutationVariables = Exact<{
  people: Array<InvitePersonInput> | InvitePersonInput;
}>;


export type InvitePeopleMutation = { invitePeople: Array<{ url: string, invite: { id: string, kind: InviteKind, state: InviteState, email: string | null, displayName: string | null, label: string | null, uses: number, maxUses: number, createdAt: string, expiresAt: string, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> } }> };

export type CreateClassLinkMutationVariables = Exact<{
  input: CreateClassLinkInput;
}>;


export type CreateClassLinkMutation = { createClassLink: { url: string, invite: { id: string, kind: InviteKind, state: InviteState, email: string | null, displayName: string | null, label: string | null, uses: number, maxUses: number, createdAt: string, expiresAt: string, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> } } };

export type RevokeInviteMutationVariables = Exact<{
  id: string;
}>;


export type RevokeInviteMutation = { revokeInvite: { id: string, kind: InviteKind, state: InviteState, email: string | null, displayName: string | null, label: string | null, uses: number, maxUses: number, createdAt: string, expiresAt: string, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> } };

export type CreateSignInLinkMutationVariables = Exact<{
  personId: string;
}>;


export type CreateSignInLinkMutation = { createSignInLink: { url: string, expiresAt: string } };

export type SuspendPersonMutationVariables = Exact<{
  id: string;
}>;


export type SuspendPersonMutation = { suspendPerson: { id: string, displayName: string, email: string, role: Role, status: PersonStatus, emailConfirmed: boolean, joinedAt: string, lastSeenAt: string | null, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> } };

export type RestorePersonMutationVariables = Exact<{
  id: string;
}>;


export type RestorePersonMutation = { restorePerson: { id: string, displayName: string, email: string, role: Role, status: PersonStatus, emailConfirmed: boolean, joinedAt: string, lastSeenAt: string | null, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> } };

export type SignOutPersonMutationVariables = Exact<{
  id: string;
}>;


export type SignOutPersonMutation = { signOutPerson: { id: string, displayName: string, email: string, role: Role, status: PersonStatus, emailConfirmed: boolean, joinedAt: string, lastSeenAt: string | null, courses: Array<{ id: string, name: string, colour: string, visibility: CourseVisibility }> } };

export type RemovePersonMutationVariables = Exact<{
  id: string;
}>;


export type RemovePersonMutation = { removePerson: string };

export type ViewerFieldsFragment = { id: string, displayName: string, email: string, role: Role, timeZone: string, dayEndsHour: number, features: Array<FeatureName>, can: { openAdmin: boolean, managePeople: boolean, manageFlags: boolean, manageCourses: boolean, createCourses: boolean } };

export type ViewerQueryVariables = Exact<{ [key: string]: never; }>;


export type ViewerQuery = { viewer: { id: string, displayName: string, email: string, role: Role, timeZone: string, dayEndsHour: number, features: Array<FeatureName>, can: { openAdmin: boolean, managePeople: boolean, manageFlags: boolean, manageCourses: boolean, createCourses: boolean } } };

export type UpdateProfileMutationVariables = Exact<{
  input: UpdateProfileInput;
}>;


export type UpdateProfileMutation = { updateProfile: { id: string, displayName: string, email: string, role: Role, timeZone: string, dayEndsHour: number, features: Array<FeatureName>, can: { openAdmin: boolean, managePeople: boolean, manageFlags: boolean, manageCourses: boolean, createCourses: boolean } } };

export type SyllabusSubjectFieldsFragment = { id: string, name: string, short: string, slot: number, can: { editSyllabus: boolean } };

export type SyllabusFlagFieldsFragment = { code: SyllabusFlagCode, text: string | null };

export type TopicFieldsFragment = { id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> };

export type SyllabusFieldsFragment = { version: number, kind: SyllabusKind, label: string | null, fileName: string | null, code: string | null, rawText: string | null, importedAt: string, updatedAt: string, editedAfterImport: boolean, units: Array<{ id: string, label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, repeats: Array<{ keep: { id: string, name: string } }> };

export type DraftUnitFieldsFragment = { label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ number: string | null, title: string, group: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> };

export type SyllabusSubjectsQueryVariables = Exact<{ [key: string]: never; }>;


export type SyllabusSubjectsQuery = { courses: Array<{ id: string, subject: { id: string, name: string, short: string, slot: number, can: { editSyllabus: boolean } } }> };

export type SyllabusQueryVariables = Exact<{
  subjectId: string;
}>;


export type SyllabusQuery = { syllabus: { version: number, kind: SyllabusKind, label: string | null, fileName: string | null, code: string | null, rawText: string | null, importedAt: string, updatedAt: string, editedAfterImport: boolean, units: Array<{ id: string, label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, repeats: Array<{ keep: { id: string, name: string } }> } | null };

export type ReceivedSyllabiQueryVariables = Exact<{
  subjectId: string;
}>;


export type ReceivedSyllabiQuery = { receivedSyllabi: Array<{ id: string, label: string, fileName: string | null, receivedOn: string, format: ReceivedFormat, code: string | null, method: string, rawText: string, readings: Array<string>, units: Array<{ label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ number: string | null, title: string, group: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }> }> };

export type PreviewSyllabusQueryVariables = Exact<{
  subjectId: string;
  text: string;
  mode: SyllabusMode;
}>;


export type PreviewSyllabusQuery = { previewSyllabus: { mode: SyllabusMode, problem: SyllabusDraftProblem | null, splitFromParagraphs: boolean, units: Array<{ label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ number: string | null, title: string, group: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, skipped: Array<{ text: string, reason: SkippedLineReason }> } };

export type ImportSyllabusMutationVariables = Exact<{
  input: ImportSyllabusInput;
}>;


export type ImportSyllabusMutation = { importSyllabus: { version: number, kind: SyllabusKind, label: string | null, fileName: string | null, code: string | null, rawText: string | null, importedAt: string, updatedAt: string, editedAfterImport: boolean, units: Array<{ id: string, label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, repeats: Array<{ keep: { id: string, name: string } }> } };

export type RemoveSyllabusMutationVariables = Exact<{
  subjectId: string;
  baseVersion: number;
}>;


export type RemoveSyllabusMutation = { removeSyllabus: { id: string, name: string, short: string, slot: number, can: { editSyllabus: boolean } } };

export type ChangeSyllabusMutationVariables = Exact<{
  subjectId: string;
  baseVersion: number;
  change: SyllabusChangeInput;
}>;


export type ChangeSyllabusMutation = { changeSyllabus: { version: number, kind: SyllabusKind, label: string | null, fileName: string | null, code: string | null, rawText: string | null, importedAt: string, updatedAt: string, editedAfterImport: boolean, units: Array<{ id: string, label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, repeats: Array<{ keep: { id: string, name: string } }> } };

export type MergeRepeatedTopicsMutationVariables = Exact<{
  subjectId: string;
  baseVersion: number;
}>;


export type MergeRepeatedTopicsMutation = { mergeRepeatedTopics: { version: number, kind: SyllabusKind, label: string | null, fileName: string | null, code: string | null, rawText: string | null, importedAt: string, updatedAt: string, editedAfterImport: boolean, units: Array<{ id: string, label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, repeats: Array<{ keep: { id: string, name: string } }> } };

export type UndoMergeMutationVariables = Exact<{
  subjectId: string;
  baseVersion: number;
}>;


export type UndoMergeMutation = { undoMerge: { version: number, kind: SyllabusKind, label: string | null, fileName: string | null, code: string | null, rawText: string | null, importedAt: string, updatedAt: string, editedAfterImport: boolean, units: Array<{ id: string, label: string, title: string, hours: string | null, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, topics: Array<{ id: string, number: string | null, title: string, group: string | null, name: string, addedByHand: boolean, flags: Array<{ code: SyllabusFlagCode, text: string | null }>, subtopics: Array<{ id: string, title: string, flags: Array<{ code: SyllabusFlagCode, text: string | null }> }> }> }>, repeats: Array<{ keep: { id: string, name: string } }> } };

export const RemoveFeatureFlagExceptionDocument: SavedMutation<RemoveFeatureFlagExceptionMutation, RemoveFeatureFlagExceptionMutationVariables> = {
  hash: '1192de5436abce3735cd7fa4d829023db22da850bc246bb6df7bb291d9005693',
  name: 'RemoveFeatureFlagException',
  answer: RemoveFeatureFlagExceptionAnswer,
  affects: ['FeatureFlag', 'Viewer'],
};

export const CourseMaterialDocument: SavedQuery<CourseMaterialQuery, CourseMaterialQueryVariables> = {
  hash: '154c801fbcd2f1113e1903698b70f79b783d01d94ee402ee5263276b2d761478',
  name: 'CourseMaterial',
  answer: CourseMaterialAnswer,
  reads: ['CourseMaterial'],
};

export const ImportSyllabusDocument: SavedMutation<ImportSyllabusMutation, ImportSyllabusMutationVariables> = {
  hash: '17c41954d3ef54f439bfcc5ca463b8cafb606e355be0cf6f6da215b9d72660ca',
  name: 'ImportSyllabus',
  answer: ImportSyllabusAnswer,
  affects: ['Syllabus'],
};

export const RemoveSyllabusDocument: SavedMutation<RemoveSyllabusMutation, RemoveSyllabusMutationVariables> = {
  hash: '19312a1cc3a5b36361db76aec6198ff96f1d07655f63b3d6a49ddc0193cd5c3a',
  name: 'RemoveSyllabus',
  answer: RemoveSyllabusAnswer,
  affects: ['Syllabus'],
};

export const CreateClassLinkDocument: SavedMutation<CreateClassLinkMutation, CreateClassLinkMutationVariables> = {
  hash: '1fe59ba4249a1102ad7bc9de83ed89139522a27bc9a985324c11fdfb730543a4',
  name: 'CreateClassLink',
  answer: CreateClassLinkAnswer,
  affects: ['Invite'],
};

export const MaterialItemDocument: SavedQuery<MaterialItemQuery, MaterialItemQueryVariables> = {
  hash: '24dadf86d4cec232ab537aaf5bde96fe238b0f959e6166ae2a19c00e2f0fc694',
  name: 'MaterialItem',
  answer: MaterialItemAnswer,
  reads: ['CourseMaterial'],
};

export const RestoreMaterialDocument: SavedMutation<RestoreMaterialMutation, RestoreMaterialMutationVariables> = {
  hash: '2acf5d4d54007feb7d258d0766623a8545d16b0b06bcf770a9ae7d0345dcddac',
  name: 'RestoreMaterial',
  answer: RestoreMaterialAnswer,
  affects: ['CourseMaterial'],
};

export const SyllabusDocument: SavedQuery<SyllabusQuery, SyllabusQueryVariables> = {
  hash: '2ef8c6e966afcf256871581fc511bd968530bfc38d7c33117c1c89da8044c6b7',
  name: 'Syllabus',
  answer: SyllabusAnswer,
  reads: ['RepeatedTopic', 'Subtopic', 'Syllabus', 'SyllabusFlag', 'Topic', 'Unit'],
};

export const SubjectsDocument: SavedQuery<SubjectsQuery, SubjectsQueryVariables> = {
  hash: '373100b97f3c422dc646bee6f49a7bd37e6117b91329efc69427c62a5502db25',
  name: 'Subjects',
  answer: SubjectsAnswer,
  reads: ['Subject'],
};

export const GiveCourseDocument: SavedMutation<GiveCourseMutation, GiveCourseMutationVariables> = {
  hash: '428eeb5c9e97be3b91a8f2f104c797d5c9b8666a2892359e65d0e31791cce0a6',
  name: 'GiveCourse',
  answer: GiveCourseAnswer,
  affects: ['Course', 'Person'],
};

export const PeopleUploadDocument: SavedQuery<PeopleUploadQuery, PeopleUploadQueryVariables> = {
  hash: '46bf37bd8450058edaea81c1600fe30832e8cab0f28a7dc4322f533742cada53',
  name: 'PeopleUpload',
  answer: PeopleUploadAnswer,
  reads: ['Course', 'PeopleUploadRow'],
};

export const SuspendPersonDocument: SavedMutation<SuspendPersonMutation, SuspendPersonMutationVariables> = {
  hash: '4ab091a6cebe3bb58ca6241636989a8b57e2283fb3c9fcbd2a31831e407b978f',
  name: 'SuspendPerson',
  answer: SuspendPersonAnswer,
  affects: ['Invite', 'Person'],
};

export const SetFeatureFlagDocument: SavedMutation<SetFeatureFlagMutation, SetFeatureFlagMutationVariables> = {
  hash: '55120844b89af8714856cc6394a3d0456627d97ad163dce2a93e131c1a9921f7',
  name: 'SetFeatureFlag',
  answer: SetFeatureFlagAnswer,
  affects: ['FeatureFlag', 'Viewer'],
};

export const PreviewSyllabusDocument: SavedQuery<PreviewSyllabusQuery, PreviewSyllabusQueryVariables> = {
  hash: '5c099aa884514b967382ad0e48695796bce4b65a6693e7e35921103b49be5e6f',
  name: 'PreviewSyllabus',
  answer: PreviewSyllabusAnswer,
  reads: ['DraftSubtopic', 'DraftTopic', 'DraftUnit', 'SkippedLine', 'SyllabusDraft', 'SyllabusFlag'],
};

export const ViewerDocument: SavedQuery<ViewerQuery, ViewerQueryVariables> = {
  hash: '5d78642e07f177399fa7113991c5c27e7510722233cc0da05deabcee42ceecbb',
  name: 'Viewer',
  answer: ViewerAnswer,
  reads: ['Viewer', 'ViewerPermissions'],
};

export const ChangeSyllabusDocument: SavedMutation<ChangeSyllabusMutation, ChangeSyllabusMutationVariables> = {
  hash: '614e9a518fca11db6d9a33abf13570cb707642006ec907be96b0cfbe97945b62',
  name: 'ChangeSyllabus',
  answer: ChangeSyllabusAnswer,
  affects: ['Syllabus'],
};

export const RevokeInviteDocument: SavedMutation<RevokeInviteMutation, RevokeInviteMutationVariables> = {
  hash: '664892d6f6acf11093c575d9ab7972714684d1570908a8a637f46d203371344f',
  name: 'RevokeInvite',
  answer: RevokeInviteAnswer,
  affects: ['Invite'],
};

export const CourseStudentsDocument: SavedQuery<CourseStudentsQuery, CourseStudentsQueryVariables> = {
  hash: '6db02a78badb168f46c2d2f7bcffe1377a43ab5ea09175cbd348da9c80a9f75b',
  name: 'CourseStudents',
  answer: CourseStudentsAnswer,
  reads: ['Person', 'PersonConnection'],
};

export const FeatureFlagsDocument: SavedQuery<FeatureFlagsQuery, FeatureFlagsQueryVariables> = {
  hash: '6f54b8b5a16ec199c06cc4a74e42de8b792068d9913e64d8ecf3933062cd84e7',
  name: 'FeatureFlags',
  answer: FeatureFlagsAnswer,
  reads: ['FeatureFlag', 'FeatureFlagException', 'Person'],
};

export const SyllabusSubjectsDocument: SavedQuery<SyllabusSubjectsQuery, SyllabusSubjectsQueryVariables> = {
  hash: '705e92d0e455a5b9bccad2b9307ec8e9b62cb87eae28721eb0b0ee49e3a0f41f',
  name: 'SyllabusSubjects',
  answer: SyllabusSubjectsAnswer,
  reads: ['Course', 'Subject', 'SubjectPermissions'],
};

export const CreateCourseDocument: SavedMutation<CreateCourseMutation, CreateCourseMutationVariables> = {
  hash: '777166af448869a6b316c39bec997f6edea9f83a8f4a7822c8ac026505f0ddcd',
  name: 'CreateCourse',
  answer: CreateCourseAnswer,
  affects: ['Course', 'Subject'],
};

export const UpdateProfileDocument: SavedMutation<UpdateProfileMutation, UpdateProfileMutationVariables> = {
  hash: '7a1aa1e7b9501191ec1e0f27b6055641f9d8696f481f8b6692cefccce845e4de',
  name: 'UpdateProfile',
  answer: UpdateProfileAnswer,
  affects: ['Person', 'Viewer'],
};

export const CreateSignInLinkDocument: SavedMutation<CreateSignInLinkMutation, CreateSignInLinkMutationVariables> = {
  hash: '7de74e72af185ecdb7d542e59e43b55d4e02edfec2f0c8bdbbe18129d3759a15',
  name: 'CreateSignInLink',
  answer: CreateSignInLinkAnswer,
  affects: [],
};

export const SetCourseEditorDocument: SavedMutation<SetCourseEditorMutation, SetCourseEditorMutationVariables> = {
  hash: '82a5db5278a041f6d32233f447935e31014e700929bc9a85aba8b5bd4e9e4bb3',
  name: 'SetCourseEditor',
  answer: SetCourseEditorAnswer,
  affects: ['Course', 'CourseEditor', 'Subject'],
};

export const UpdateCourseDocument: SavedMutation<UpdateCourseMutation, UpdateCourseMutationVariables> = {
  hash: '908c228aea90017c2f18030e40a59b075edded04e9037c39bf25c20c467b0674',
  name: 'UpdateCourse',
  answer: UpdateCourseAnswer,
  affects: ['Course', 'Subject'],
};

export const CourseEditorsDocument: SavedQuery<CourseEditorsQuery, CourseEditorsQueryVariables> = {
  hash: '918464ff02ae43e8cd309c952406d5717493dc7f5f40ce72abd1e437cecac696',
  name: 'CourseEditors',
  answer: CourseEditorsAnswer,
  reads: ['CourseEditor', 'Person'],
};

export const LibraryNoteDocument: SavedQuery<LibraryNoteQuery, LibraryNoteQueryVariables> = {
  hash: '979fd9719c266f7180a8f61f6b1a5a711f31fc22b397de496fbacffdefb867c3',
  name: 'LibraryNote',
  answer: LibraryNoteAnswer,
  reads: ['Course', 'LibraryMaterial', 'Subject'],
};

export const InvitePeopleDocument: SavedMutation<InvitePeopleMutation, InvitePeopleMutationVariables> = {
  hash: '9ae150f42a14f4b827826fc42c25b2fed87784c985d756943074515ec98c419a',
  name: 'InvitePeople',
  answer: InvitePeopleAnswer,
  affects: ['Invite'],
};

export const SetMaterialStatusDocument: SavedMutation<SetMaterialStatusMutation, SetMaterialStatusMutationVariables> = {
  hash: 'a278c7b141b426cc5f0a24988371643c98a373d134b3421f7af98d1cab2e75c7',
  name: 'SetMaterialStatus',
  answer: SetMaterialStatusAnswer,
  affects: ['LibraryMaterial'],
};

export const UpdateSubjectDocument: SavedMutation<UpdateSubjectMutation, UpdateSubjectMutationVariables> = {
  hash: 'a4548f41ab7b65745abee5dc407f6f9709f269603a62aff2decc6bfc94ded650',
  name: 'UpdateSubject',
  answer: UpdateSubjectAnswer,
  affects: ['Course', 'Subject'],
};

export const PeopleDocument: SavedQuery<PeopleQuery, PeopleQueryVariables> = {
  hash: 'a49d4a8c379c89ada3a75bc931c03f8fe3e6f29a9353a7b140e94c17f72b4184',
  name: 'People',
  answer: PeopleAnswer,
  reads: ['Course', 'Person', 'PersonConnection'],
};

export const ManagedCoursesDocument: SavedQuery<ManagedCoursesQuery, ManagedCoursesQueryVariables> = {
  hash: 'a640711d762abee8ff3020a47fa10988fb64de762d6054c80f549f5958f95fb7',
  name: 'ManagedCourses',
  answer: ManagedCoursesAnswer,
  reads: ['Course', 'CoursePermissions', 'Subject'],
};

export const DeleteMaterialDocument: SavedMutation<DeleteMaterialMutation, DeleteMaterialMutationVariables> = {
  hash: 'a6ae7fae3fe01480895cdf32205e50252fb3af92ecbb9957176249a417ec9969',
  name: 'DeleteMaterial',
  answer: DeleteMaterialAnswer,
  affects: ['CourseMaterial', 'LibraryMaterial'],
};

export const RestorePersonDocument: SavedMutation<RestorePersonMutation, RestorePersonMutationVariables> = {
  hash: 'a9a4246e6abdb49c7268af42a0af48cb5811c11f5bc9decce1e1c6bfda6c245a',
  name: 'RestorePerson',
  answer: RestorePersonAnswer,
  affects: ['Person'],
};

export const TakeCourseDocument: SavedMutation<TakeCourseMutation, TakeCourseMutationVariables> = {
  hash: 'b4169b255f6cde47f064ac21ab8bf7ce9cd60f33a15e578616f4238cae4cf307',
  name: 'TakeCourse',
  answer: TakeCourseAnswer,
  affects: ['Course', 'Person'],
};

export const UpdateMaterialDocument: SavedMutation<UpdateMaterialMutation, UpdateMaterialMutationVariables> = {
  hash: 'b4ca902a4d175b81cbb268e98bdab410b3072f9db98584312e34e2eac11d68a2',
  name: 'UpdateMaterial',
  answer: UpdateMaterialAnswer,
  affects: ['CourseMaterial', 'LibraryMaterial'],
};

export const RemovePersonDocument: SavedMutation<RemovePersonMutation, RemovePersonMutationVariables> = {
  hash: 'ba9c3363e14cd324e025676cd31fb9e861d17d38d8cca1ac9d6668d59fa55acf',
  name: 'RemovePerson',
  answer: RemovePersonAnswer,
  affects: ['FeatureFlag', 'Invite', 'Person'],
};

export const LibraryDocument: SavedQuery<LibraryQuery, LibraryQueryVariables> = {
  hash: 'bca8c71def06c5e202e2bb1c721ac7ea0e876548393651f532e361eb9922f9fb',
  name: 'Library',
  answer: LibraryAnswer,
  reads: ['Course', 'LibraryMaterial', 'Subject'],
};

export const SignOutPersonDocument: SavedMutation<SignOutPersonMutation, SignOutPersonMutationVariables> = {
  hash: 'c4b8248268c3b78037e7c56dbc96a4bac43d3ac7706836ca7397d204cb7c779f',
  name: 'SignOutPerson',
  answer: SignOutPersonAnswer,
  affects: ['Invite', 'Person'],
};

export const MoveMaterialDocument: SavedMutation<MoveMaterialMutation, MoveMaterialMutationVariables> = {
  hash: 'c645b02823570cd9c50d5941ffbc91f1584eb11600a0646893fb6055fa46d8d9',
  name: 'MoveMaterial',
  answer: MoveMaterialAnswer,
  affects: ['CourseMaterial', 'LibraryMaterial'],
};

export const SetMaterialPublishedDocument: SavedMutation<SetMaterialPublishedMutation, SetMaterialPublishedMutationVariables> = {
  hash: 'caa841ee63d704ec61e03319240fba141eebf5c5bb42926758c203da05fe1700',
  name: 'SetMaterialPublished',
  answer: SetMaterialPublishedAnswer,
  affects: ['CourseMaterial', 'LibraryMaterial'],
};

export const CoursesDocument: SavedQuery<CoursesQuery, CoursesQueryVariables> = {
  hash: 'd2050710b0d421a5989cf1c4b60b2a679cffbb1bec55e23797c620bb871f91e0',
  name: 'Courses',
  answer: CoursesAnswer,
  reads: ['Course'],
};

export const ReceivedSyllabiDocument: SavedQuery<ReceivedSyllabiQuery, ReceivedSyllabiQueryVariables> = {
  hash: 'd4715d6eb14ecf04ed5cf9ea63cb0c6877ad3a7121574f83ac87319c197951de',
  name: 'ReceivedSyllabi',
  answer: ReceivedSyllabiAnswer,
  reads: ['DraftSubtopic', 'DraftTopic', 'DraftUnit', 'ReceivedSyllabus', 'SyllabusFlag'],
};

export const AddMaterialDocument: SavedMutation<AddMaterialMutation, AddMaterialMutationVariables> = {
  hash: 'db02c9c18cea376b5ad6e45b6bda43e44ed5f9acfefc1be5b58ed149ff17ac97',
  name: 'AddMaterial',
  answer: AddMaterialAnswer,
  affects: ['CourseMaterial'],
};

export const UndoMergeDocument: SavedMutation<UndoMergeMutation, UndoMergeMutationVariables> = {
  hash: 'e2fc1627c7861f48d9a32c1792749873c4e59a3845f144eb5c89bd66785b3450',
  name: 'UndoMerge',
  answer: UndoMergeAnswer,
  affects: ['Syllabus'],
};

export const SetFeatureFlagExceptionDocument: SavedMutation<SetFeatureFlagExceptionMutation, SetFeatureFlagExceptionMutationVariables> = {
  hash: 'f9f0d847174070ce5d4cfd2b60b54ade655bd3457a1d168787725dee54c905e3',
  name: 'SetFeatureFlagException',
  answer: SetFeatureFlagExceptionAnswer,
  affects: ['FeatureFlag', 'Viewer'],
};

export const MergeRepeatedTopicsDocument: SavedMutation<MergeRepeatedTopicsMutation, MergeRepeatedTopicsMutationVariables> = {
  hash: 'fb5dcf5b4e0fd65d89c176390de4fe668efedf4d13b3f59a170bb4f15d8020f5',
  name: 'MergeRepeatedTopics',
  answer: MergeRepeatedTopicsAnswer,
  affects: ['Syllabus'],
};

export const InvitesDocument: SavedQuery<InvitesQuery, InvitesQueryVariables> = {
  hash: 'fcf1be4872f3447a81ecb6fa26f8ba0312c0de030634161b147c9f8dc518b07a',
  name: 'Invites',
  answer: InvitesAnswer,
  reads: ['Course', 'Invite'],
};
