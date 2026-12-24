// Generated from contracts/graphql and the website's .graphql files by `mise run gen`. Do not edit.
// What each operation's answer has to look like, after its selection set.
import { z } from '../config/zod';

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

const ViewerFields = z.object({ can: z.object({ manageFlags: z.boolean(), managePeople: z.boolean(), openAdmin: z.boolean() }), dayEndsHour: z.int(), displayName: z.string(), email: z.string(), features: z.array(z.enum(['AI_GRADING', 'GROUP_TESTS', 'MOCK_TESTS', 'EXAM_RESCUE', 'BOOK_QUESTIONS', 'SPEED_EXTENSION', 'OFFLINE_TICKS', 'OPEN_CLASS_LINKS', 'COURSE_MATERIAL'])), id: z.string(), role: z.enum(['OWNER', 'STUDENT']), timeZone: z.string() });

export const ViewerAnswer = z.object({ viewer: ViewerFields });

export const UpdateProfileAnswer = z.object({ updateProfile: ViewerFields });
