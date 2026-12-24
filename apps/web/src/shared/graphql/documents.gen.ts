// Generated from contracts/graphql and the website's .graphql files by `mise run gen`. Do not edit.
import type { SavedMutation, SavedQuery } from './saved-operation';
import {
  CoursesAnswer,
  CreateClassLinkAnswer,
  CreateSignInLinkAnswer,
  FeatureFlagsAnswer,
  InvitePeopleAnswer,
  InvitesAnswer,
  PeopleAnswer,
  PeopleUploadAnswer,
  RemoveFeatureFlagExceptionAnswer,
  RemovePersonAnswer,
  RestorePersonAnswer,
  RevokeInviteAnswer,
  SetFeatureFlagAnswer,
  SetFeatureFlagExceptionAnswer,
  SignOutPersonAnswer,
  SuspendPersonAnswer,
  UpdateProfileAnswer,
  ViewerAnswer,
} from './answer-schemas.gen';

/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type CourseVisibility =
  /** Only the people the course was given to. */
  | 'ASSIGNED'
  /** Everyone who is signed in. */
  | 'EVERYONE';

export type CreateClassLinkInput = {
  courseIds?: Array<string>;
  label: string;
  maxUses: number;
  validDays: number;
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

export type Role =
  | 'OWNER'
  | 'STUDENT';

export type UpdateProfileInput = {
  dayEndsHour?: number | null | undefined;
  displayName?: string | null | undefined;
  timeZone?: string | null | undefined;
};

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

export type ViewerFieldsFragment = { id: string, displayName: string, email: string, role: Role, timeZone: string, dayEndsHour: number, features: Array<FeatureName>, can: { openAdmin: boolean, managePeople: boolean, manageFlags: boolean } };

export type ViewerQueryVariables = Exact<{ [key: string]: never; }>;


export type ViewerQuery = { viewer: { id: string, displayName: string, email: string, role: Role, timeZone: string, dayEndsHour: number, features: Array<FeatureName>, can: { openAdmin: boolean, managePeople: boolean, manageFlags: boolean } } };

export type UpdateProfileMutationVariables = Exact<{
  input: UpdateProfileInput;
}>;


export type UpdateProfileMutation = { updateProfile: { id: string, displayName: string, email: string, role: Role, timeZone: string, dayEndsHour: number, features: Array<FeatureName>, can: { openAdmin: boolean, managePeople: boolean, manageFlags: boolean } } };

export const RemoveFeatureFlagExceptionDocument: SavedMutation<RemoveFeatureFlagExceptionMutation, RemoveFeatureFlagExceptionMutationVariables> = {
  hash: '1192de5436abce3735cd7fa4d829023db22da850bc246bb6df7bb291d9005693',
  name: 'RemoveFeatureFlagException',
  answer: RemoveFeatureFlagExceptionAnswer,
  affects: ['FeatureFlag', 'Viewer'],
};

export const CreateClassLinkDocument: SavedMutation<CreateClassLinkMutation, CreateClassLinkMutationVariables> = {
  hash: '1fe59ba4249a1102ad7bc9de83ed89139522a27bc9a985324c11fdfb730543a4',
  name: 'CreateClassLink',
  answer: CreateClassLinkAnswer,
  affects: ['Invite'],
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

export const RevokeInviteDocument: SavedMutation<RevokeInviteMutation, RevokeInviteMutationVariables> = {
  hash: '664892d6f6acf11093c575d9ab7972714684d1570908a8a637f46d203371344f',
  name: 'RevokeInvite',
  answer: RevokeInviteAnswer,
  affects: ['Invite'],
};

export const FeatureFlagsDocument: SavedQuery<FeatureFlagsQuery, FeatureFlagsQueryVariables> = {
  hash: '6f54b8b5a16ec199c06cc4a74e42de8b792068d9913e64d8ecf3933062cd84e7',
  name: 'FeatureFlags',
  answer: FeatureFlagsAnswer,
  reads: ['FeatureFlag', 'FeatureFlagException', 'Person'],
};

export const CreateSignInLinkDocument: SavedMutation<CreateSignInLinkMutation, CreateSignInLinkMutationVariables> = {
  hash: '7de74e72af185ecdb7d542e59e43b55d4e02edfec2f0c8bdbbe18129d3759a15',
  name: 'CreateSignInLink',
  answer: CreateSignInLinkAnswer,
  affects: [],
};

export const InvitePeopleDocument: SavedMutation<InvitePeopleMutation, InvitePeopleMutationVariables> = {
  hash: '9ae150f42a14f4b827826fc42c25b2fed87784c985d756943074515ec98c419a',
  name: 'InvitePeople',
  answer: InvitePeopleAnswer,
  affects: ['Invite'],
};

export const PeopleDocument: SavedQuery<PeopleQuery, PeopleQueryVariables> = {
  hash: 'a49d4a8c379c89ada3a75bc931c03f8fe3e6f29a9353a7b140e94c17f72b4184',
  name: 'People',
  answer: PeopleAnswer,
  reads: ['Course', 'Person', 'PersonConnection'],
};

export const RestorePersonDocument: SavedMutation<RestorePersonMutation, RestorePersonMutationVariables> = {
  hash: 'a9a4246e6abdb49c7268af42a0af48cb5811c11f5bc9decce1e1c6bfda6c245a',
  name: 'RestorePerson',
  answer: RestorePersonAnswer,
  affects: ['Person'],
};

export const UpdateProfileDocument: SavedMutation<UpdateProfileMutation, UpdateProfileMutationVariables> = {
  hash: 'af7c10db486f5547c979ba3c70083b5cfbd0752ee8391d49b4f5a948b182a408',
  name: 'UpdateProfile',
  answer: UpdateProfileAnswer,
  affects: ['Person', 'Viewer'],
};

export const RemovePersonDocument: SavedMutation<RemovePersonMutation, RemovePersonMutationVariables> = {
  hash: 'ba9c3363e14cd324e025676cd31fb9e861d17d38d8cca1ac9d6668d59fa55acf',
  name: 'RemovePerson',
  answer: RemovePersonAnswer,
  affects: ['FeatureFlag', 'Invite', 'Person'],
};

export const SignOutPersonDocument: SavedMutation<SignOutPersonMutation, SignOutPersonMutationVariables> = {
  hash: 'c4b8248268c3b78037e7c56dbc96a4bac43d3ac7706836ca7397d204cb7c779f',
  name: 'SignOutPerson',
  answer: SignOutPersonAnswer,
  affects: ['Invite', 'Person'],
};

export const CoursesDocument: SavedQuery<CoursesQuery, CoursesQueryVariables> = {
  hash: 'd2050710b0d421a5989cf1c4b60b2a679cffbb1bec55e23797c620bb871f91e0',
  name: 'Courses',
  answer: CoursesAnswer,
  reads: ['Course'],
};

export const ViewerDocument: SavedQuery<ViewerQuery, ViewerQueryVariables> = {
  hash: 'e34be109f9f45bec9adb780f8af5639ad3d9171690f53d5b51b5a528e698f7ce',
  name: 'Viewer',
  answer: ViewerAnswer,
  reads: ['Viewer', 'ViewerPermissions'],
};

export const SetFeatureFlagExceptionDocument: SavedMutation<SetFeatureFlagExceptionMutation, SetFeatureFlagExceptionMutationVariables> = {
  hash: 'f9f0d847174070ce5d4cfd2b60b54ade655bd3457a1d168787725dee54c905e3',
  name: 'SetFeatureFlagException',
  answer: SetFeatureFlagExceptionAnswer,
  affects: ['FeatureFlag', 'Viewer'],
};

export const InvitesDocument: SavedQuery<InvitesQuery, InvitesQueryVariables> = {
  hash: 'fcf1be4872f3447a81ecb6fa26f8ba0312c0de030634161b147c9f8dc518b07a',
  name: 'Invites',
  answer: InvitesAnswer,
  reads: ['Course', 'Invite'],
};
