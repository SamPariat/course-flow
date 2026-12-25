import type { Page, Route } from '@playwright/test';
import { z } from 'zod';

// eslint-disable-next-line import-x/no-relative-packages -- Types only; naming the site as a dependency would change the lockfile.
import type * as contract from '../../../apps/web/src/shared/graphql/documents.gen.ts';

const course: contract.CoursesQuery['courses'][number] = {
  id: 'course-1',
  name: 'Operating Systems',
  colour: '#b34444',
  visibility: 'EVERYONE',
};
const ben: contract.PeopleQuery['people']['nodes'][number] = {
  id: 'person-2',
  displayName: 'Ben Shah',
  email: 'ben.shah@example.com',
  role: 'STUDENT',
  status: 'ACTIVE',
  emailConfirmed: true,
  joinedAt: '2026-10-01T09:00:00Z',
  lastSeenAt: '2026-12-20T09:00:00Z',
  courses: [course],
};
const invite: contract.InvitesQuery['invites'][number] = {
  id: 'invite-1',
  kind: 'PERSONAL',
  state: 'OPEN',
  email: 'cara.das@example.com',
  displayName: 'Cara Das',
  label: null,
  courses: [],
  uses: 0,
  maxUses: 1,
  createdAt: '2026-12-20T09:00:00Z',
  expiresAt: '2027-01-03T09:00:00Z',
};
const flagNames: readonly contract.FeatureName[] = [
  'AI_GRADING',
  'GROUP_TESTS',
  'MOCK_TESTS',
  'EXAM_RESCUE',
  'BOOK_QUESTIONS',
  'SPEED_EXTENSION',
  'OFFLINE_TICKS',
  'OPEN_CLASS_LINKS',
  'COURSE_MATERIAL',
];
const flag = (name: contract.FeatureName): contract.FeatureFlagsQuery['featureFlags'][number] => ({
  name,
  enabled: name === 'MOCK_TESTS',
  updatedAt: null,
  exceptions: [],
});
const flags = flagNames.map((name) => flag(name));
const firstFlag = flag('AI_GRADING');

/** What each operation answers, typed by the contract, so that an answer the API could not give does not compile. */
interface Answers {
  Viewer: contract.ViewerQuery;
  UpdateProfile: contract.UpdateProfileMutation;
  Courses: contract.CoursesQuery;
  ManagedCourses: contract.ManagedCoursesQuery;
  Subjects: contract.SubjectsQuery;
  People: contract.PeopleQuery;
  Invites: contract.InvitesQuery;
  PeopleUpload: contract.PeopleUploadQuery;
  InvitePeople: contract.InvitePeopleMutation;
  CreateClassLink: contract.CreateClassLinkMutation;
  RemovePerson: contract.RemovePersonMutation;
  FeatureFlags: contract.FeatureFlagsQuery;
  SetFeatureFlag: contract.SetFeatureFlagMutation;
  SetFeatureFlagException: contract.SetFeatureFlagExceptionMutation;
  RemoveFeatureFlagException: contract.RemoveFeatureFlagExceptionMutation;
  RevokeInvite: contract.RevokeInviteMutation;
  CreateSignInLink: contract.CreateSignInLinkMutation;
  SuspendPerson: contract.SuspendPersonMutation;
  RestorePerson: contract.RestorePersonMutation;
  SignOutPerson: contract.SignOutPersonMutation;
}

const operationSchema = z.object({ operationName: z.string() });

interface Options {
  /** Who is there: nobody, the owner or a student. */
  who?: 'nobody' | 'owner' | 'student';
  /** What the link on `/join` turns out to be. */
  invite?: 'class' | 'personal' | 'sign_in';
}

/** The API as the browser sees it, answered here, for states the real one is slow or unable to get into. */
export class FakeApi {
  /** What was asked to change, in order: the operation or the method and path. */
  public readonly changes: string[] = [];
  /** While false, nothing answers. */
  public isUp = true;
  #who: NonNullable<Options['who']>;
  readonly #invite: NonNullable<Options['invite']>;
  readonly #page: Page;

  public constructor(page: Page, { who = 'owner', invite: kind = 'personal' }: Options = {}) {
    this.#page = page;
    this.#who = who;
    this.#invite = kind;
  }

  public async start(): Promise<void> {
    await this.#page.route('**/api/v1/**', async (route) => this.#rest(route));
    await this.#page.route('**/api/graphql', async (route) => this.#graphql(route));
  }

  /** From now on nobody is signed in, as after a refusal with SIGNED_OUT. Otherwise the sign-in page sends them back in. */
  public endSession(): void {
    this.#who = 'nobody';
  }

  async #rest(route: Route): Promise<void> {
    if (!this.isUp) return route.abort();
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/client-logs') return route.fulfill({ status: 204 });
    if (path === '/session' && method === 'GET') {
      return route.fulfill({ json: { signedIn: this.#who !== 'nobody' } });
    }
    if (path === '/invites/look') {
      const email = this.#invite === 'class' ? null : 'cara.das@example.com';
      return route.fulfill({ json: { kind: this.#invite, displayName: email === null ? null : 'Cara Das', email } });
    }
    this.changes.push(`${method} ${path}`);
    if (path === '/device-links') {
      const expiresAt = new Date(Date.now() + 300_000).toISOString();
      return route.fulfill({ status: 201, json: { code: 'ABCD-EFGH', expiresAt, secondsLeft: 300 } });
    }
    if (path === '/session' && method === 'DELETE') this.#who = 'nobody';
    return route.fulfill({ status: 204 });
  }

  async #graphql(route: Route): Promise<void> {
    if (!this.isUp) return route.abort();
    const { operationName } = operationSchema.parse(route.request().postDataJSON());
    const isOwner = this.#who === 'owner';
    const viewer: contract.ViewerQuery['viewer'] = {
      id: 'viewer-1',
      displayName: 'Ana Rao',
      email: 'ana.rao@example.com',
      role: isOwner ? 'OWNER' : 'STUDENT',
      timeZone: 'Europe/Paris',
      dayEndsHour: 4,
      features: ['OPEN_CLASS_LINKS'],
      can: {
        openAdmin: isOwner,
        managePeople: isOwner,
        manageFlags: isOwner,
        manageCourses: isOwner,
        createCourses: isOwner,
      },
    };
    const made: contract.InvitePeopleMutation['invitePeople'][number] = {
      url: 'http://localhost:4300/join#made-up-token',
      invite,
    };
    const answers: Answers = {
      Viewer: { viewer },
      UpdateProfile: { updateProfile: viewer },
      Courses: { courses: [course] },
      ManagedCourses: {
        managedCourses: [
          {
            ...course,
            subject: { id: 'os', name: 'Operating Systems', short: 'OS', slot: 0 },
            can: { manage: true, editMaterial: true },
          },
        ],
      },
      Subjects: { subjects: [{ id: 'os', name: 'Operating Systems', short: 'OS', slot: 0 }] },
      People: { people: { nodes: [ben], total: 1, endCursor: null } },
      Invites: { invites: [invite] },
      PeopleUpload: {
        previewPeopleUpload: [
          { line: 2, email: 'dev.nair@example.com', displayName: 'Dev Nair', courses: [course], problems: [] },
          { line: 3, email: 'not-an-address', displayName: '', courses: [], problems: ['EMAIL_WRONG'] },
        ],
      },
      InvitePeople: { invitePeople: [made] },
      CreateClassLink: { createClassLink: made },
      RemovePerson: { removePerson: ben.id },
      FeatureFlags: { featureFlags: flags },
      SetFeatureFlag: { setFeatureFlag: firstFlag },
      SetFeatureFlagException: { setFeatureFlagException: firstFlag },
      RemoveFeatureFlagException: { removeFeatureFlagException: firstFlag },
      RevokeInvite: { revokeInvite: invite },
      CreateSignInLink: { createSignInLink: { url: made.url, expiresAt: invite.expiresAt } },
      SuspendPerson: { suspendPerson: ben },
      RestorePerson: { restorePerson: ben },
      SignOutPerson: { signOutPerson: ben },
    };
    const byName: Readonly<Record<string, unknown>> = { ...answers };
    if (
      ![
        'Viewer',
        'Courses',
        'ManagedCourses',
        'Subjects',
        'People',
        'Invites',
        'FeatureFlags',
        'PeopleUpload',
      ].includes(operationName)
    ) {
      this.changes.push(operationName);
    }
    return route.fulfill({ json: { data: byName[operationName] ?? {} } });
  }
}
