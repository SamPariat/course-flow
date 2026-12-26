// Generated from contracts/graphql and the website's .graphql files by `mise run gen`. Do not edit.
// What each operation's answer has to look like, after its selection set.
import { z } from '../config/zod';

const LibraryFields = z.object({ course: z.object({ colour: z.string(), id: z.string(), name: z.string(), subject: z.object({ id: z.string(), name: z.string(), short: z.string() }) }), id: z.string(), kind: z.enum(['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE']), status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']), title: z.string(), updatedAt: z.string(), url: z.string().nullable() });

export const LibraryAnswer = z.object({ library: z.array(LibraryFields) });

export const LibraryNoteAnswer = z.object({ libraryMaterial: z.object({ markdown: z.string().nullable(), course: z.object({ colour: z.string(), id: z.string(), name: z.string(), subject: z.object({ id: z.string(), name: z.string(), short: z.string() }) }), id: z.string(), kind: z.enum(['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE']), status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']), title: z.string(), updatedAt: z.string(), url: z.string().nullable() }) });

export const SetMaterialStatusAnswer = z.object({ setMaterialStatus: LibraryFields });

const ManagedSubjectFields = z.object({ id: z.string(), name: z.string(), short: z.string(), slot: z.int() });

const ManagedCourseFields = z.object({ can: z.object({ editMaterial: z.boolean(), manage: z.boolean() }), colour: z.string(), id: z.string(), name: z.string(), subject: ManagedSubjectFields, visibility: z.enum(['EVERYONE', 'ASSIGNED']) });

export const ManagedCoursesAnswer = z.object({ managedCourses: z.array(ManagedCourseFields) });

export const SubjectsAnswer = z.object({ subjects: z.array(ManagedSubjectFields) });

const CourseStudentFields = z.object({ displayName: z.string(), email: z.string(), id: z.string() });

export const CourseStudentsAnswer = z.object({ courseStudents: z.object({ endCursor: z.string().nullable(), nodes: z.array(CourseStudentFields), total: z.int() }) });

export const CourseEditorsAnswer = z.object({ courseEditors: z.array(z.object({ grades: z.boolean(), material: z.boolean(), person: CourseStudentFields, tests: z.boolean() })) });

export const CreateCourseAnswer = z.object({ createCourse: ManagedCourseFields });

export const UpdateCourseAnswer = z.object({ updateCourse: ManagedCourseFields });

export const UpdateSubjectAnswer = z.object({ updateSubject: ManagedSubjectFields });

export const GiveCourseAnswer = z.object({ giveCourse: z.object({ id: z.string() }) });

export const TakeCourseAnswer = z.object({ takeCourse: z.object({ id: z.string() }) });

export const SetCourseEditorAnswer = z.object({ setCourseEditor: z.object({ id: z.string() }) });

const CourseMaterialFields = z.object({ markdown: z.string().nullable(), deletedAt: z.string().nullable(), id: z.string(), kind: z.enum(['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE']), published: z.boolean(), title: z.string(), updatedAt: z.string(), url: z.string().nullable(), version: z.int() });

export const MaterialItemAnswer = z.object({ materialItem: CourseMaterialFields });

const CourseMaterialRow = z.object({ deletedAt: z.string().nullable(), id: z.string(), kind: z.enum(['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'PAGE']), published: z.boolean(), title: z.string(), updatedAt: z.string(), url: z.string().nullable(), version: z.int() });

export const CourseMaterialAnswer = z.object({ courseMaterial: z.array(CourseMaterialRow) });

export const AddMaterialAnswer = z.object({ addMaterial: CourseMaterialFields });

export const UpdateMaterialAnswer = z.object({ updateMaterial: CourseMaterialFields });

export const SetMaterialPublishedAnswer = z.object({ setMaterialPublished: CourseMaterialFields });

export const MoveMaterialAnswer = z.object({ moveMaterial: CourseMaterialFields });

export const DeleteMaterialAnswer = z.object({ deleteMaterial: CourseMaterialFields });

export const RestoreMaterialAnswer = z.object({ restoreMaterial: CourseMaterialFields });

const FlagFields = z.object({ enabled: z.boolean(), exceptions: z.array(z.object({ enabled: z.boolean(), person: z.object({ displayName: z.string(), email: z.string(), id: z.string() }) })), name: z.enum(['AI_GRADING', 'GROUP_TESTS', 'MOCK_TESTS', 'EXAM_RESCUE', 'BOOK_QUESTIONS', 'SPEED_EXTENSION', 'OFFLINE_TICKS', 'OPEN_CLASS_LINKS', 'COURSE_MATERIAL']), updatedAt: z.string().nullable() });

export const FeatureFlagsAnswer = z.object({ featureFlags: z.array(FlagFields) });

export const SetFeatureFlagAnswer = z.object({ setFeatureFlag: FlagFields });

export const SetFeatureFlagExceptionAnswer = z.object({ setFeatureFlagException: FlagFields });

export const RemoveFeatureFlagExceptionAnswer = z.object({ removeFeatureFlagException: FlagFields });

const CourseFields = z.object({ colour: z.string(), id: z.string(), name: z.string(), visibility: z.enum(['EVERYONE', 'ASSIGNED']) });

export const CoursesAnswer = z.object({ courses: z.array(CourseFields) });

const PersonFields = z.object({ courses: z.array(CourseFields), displayName: z.string(), email: z.string(), emailConfirmed: z.boolean(), id: z.string(), joinedAt: z.string(), lastSeenAt: z.string().nullable(), role: z.enum(['OWNER', 'STUDENT']), status: z.enum(['ACTIVE', 'SUSPENDED']) });

export const PeopleAnswer = z.object({ people: z.object({ endCursor: z.string().nullable(), nodes: z.array(PersonFields), total: z.int() }) });

const InviteFields = z.object({ courses: z.array(CourseFields), createdAt: z.string(), displayName: z.string().nullable(), email: z.string().nullable(), expiresAt: z.string(), id: z.string(), kind: z.enum(['PERSONAL', 'CLASS']), label: z.string().nullable(), maxUses: z.int(), state: z.enum(['OPEN', 'USED', 'EXPIRED', 'REVOKED']), uses: z.int() });

export const InvitesAnswer = z.object({ invites: z.array(InviteFields) });

export const PeopleUploadAnswer = z.object({ previewPeopleUpload: z.array(z.object({ courses: z.array(CourseFields), displayName: z.string().nullable(), email: z.string(), line: z.int(), problems: z.array(z.enum(['LINE_UNREADABLE', 'EMAIL_MISSING', 'EMAIL_WRONG', 'EMAIL_TWICE', 'ALREADY_JOINED', 'NAME_TOO_LONG', 'COURSE_UNKNOWN'])) })) });

export const InvitePeopleAnswer = z.object({ invitePeople: z.array(z.object({ invite: InviteFields, url: z.string() })) });

export const CreateClassLinkAnswer = z.object({ createClassLink: z.object({ invite: InviteFields, url: z.string() }) });

export const RevokeInviteAnswer = z.object({ revokeInvite: InviteFields });

export const CreateSignInLinkAnswer = z.object({ createSignInLink: z.object({ expiresAt: z.string(), url: z.string() }) });

export const SuspendPersonAnswer = z.object({ suspendPerson: PersonFields });

export const RestorePersonAnswer = z.object({ restorePerson: PersonFields });

export const SignOutPersonAnswer = z.object({ signOutPerson: PersonFields });

export const RemovePersonAnswer = z.object({ removePerson: z.string() });

const ViewerFields = z.object({ can: z.object({ createCourses: z.boolean(), manageCourses: z.boolean(), manageFlags: z.boolean(), managePeople: z.boolean(), openAdmin: z.boolean() }), dayEndsHour: z.int(), displayName: z.string(), email: z.string(), features: z.array(z.enum(['AI_GRADING', 'GROUP_TESTS', 'MOCK_TESTS', 'EXAM_RESCUE', 'BOOK_QUESTIONS', 'SPEED_EXTENSION', 'OFFLINE_TICKS', 'OPEN_CLASS_LINKS', 'COURSE_MATERIAL'])), id: z.string(), role: z.enum(['OWNER', 'STUDENT']), timeZone: z.string() });

export const ViewerAnswer = z.object({ viewer: ViewerFields });

export const UpdateProfileAnswer = z.object({ updateProfile: ViewerFields });

const SyllabusSubjectFields = z.object({ can: z.object({ editSyllabus: z.boolean() }), id: z.string(), name: z.string(), short: z.string(), slot: z.int() });

export const SyllabusSubjectsAnswer = z.object({ courses: z.array(z.object({ id: z.string(), subject: SyllabusSubjectFields })) });

const SyllabusFlagFields = z.object({ code: z.enum(['NO_UNIT_HEADINGS', 'NO_TOPICS', 'NOTE']), text: z.string().nullable() });

const TopicFields = z.object({ addedByHand: z.boolean(), flags: z.array(SyllabusFlagFields), group: z.string().nullable(), id: z.string(), name: z.string(), number: z.string().nullable(), subtopics: z.array(z.object({ flags: z.array(SyllabusFlagFields), id: z.string(), title: z.string() })), title: z.string() });

const SyllabusFields = z.object({ code: z.string().nullable(), editedAfterImport: z.boolean(), fileName: z.string().nullable(), importedAt: z.string(), kind: z.enum(['RECEIVED', 'PASTED', 'FILE', 'JSON', 'MANUAL']), label: z.string().nullable(), rawText: z.string().nullable(), repeats: z.array(z.object({ keep: z.object({ id: z.string(), name: z.string() }) })), units: z.array(z.object({ flags: z.array(SyllabusFlagFields), hours: z.string().nullable(), id: z.string(), label: z.string(), title: z.string(), topics: z.array(TopicFields) })), updatedAt: z.string(), version: z.int() });

export const SyllabusAnswer = z.object({ syllabus: SyllabusFields.nullable() });

const DraftUnitFields = z.object({ flags: z.array(SyllabusFlagFields), hours: z.string().nullable(), label: z.string(), title: z.string(), topics: z.array(z.object({ flags: z.array(SyllabusFlagFields), group: z.string().nullable(), number: z.string().nullable(), subtopics: z.array(z.object({ flags: z.array(SyllabusFlagFields), title: z.string() })), title: z.string() })) });

export const ReceivedSyllabiAnswer = z.object({ receivedSyllabi: z.array(z.object({ code: z.string().nullable(), fileName: z.string().nullable(), format: z.enum(['PDF', 'IMAGE', 'TEXT']), id: z.string(), label: z.string(), method: z.string(), rawText: z.string(), readings: z.array(z.string()), receivedOn: z.string(), units: z.array(DraftUnitFields) })) });

export const PreviewSyllabusAnswer = z.object({ previewSyllabus: z.object({ mode: z.enum(['AUTO', 'LINES', 'PARAGRAPH', 'JSON']), problem: z.enum(['JSON_UNREADABLE', 'JSON_WITHOUT_UNITS', 'TOO_LARGE']).nullable(), skipped: z.array(z.object({ reason: z.enum(['NOT_CONTENT', 'PART_OF_NOT_CONTENT', 'BEFORE_FIRST_UNIT']), text: z.string() })), splitFromParagraphs: z.boolean(), units: z.array(DraftUnitFields) }) });

export const ImportSyllabusAnswer = z.object({ importSyllabus: SyllabusFields });

export const RemoveSyllabusAnswer = z.object({ removeSyllabus: SyllabusSubjectFields });

export const ChangeSyllabusAnswer = z.object({ changeSyllabus: SyllabusFields });

export const MergeRepeatedTopicsAnswer = z.object({ mergeRepeatedTopics: SyllabusFields });

export const UndoMergeAnswer = z.object({ undoMerge: SyllabusFields });
