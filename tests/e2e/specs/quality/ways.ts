// The ways in, Settings and Admin → People, brought into each of their states with made-up people.
import { expect, type Page } from '@playwright/test';

import { FakeApi } from '../../src/fake-api.ts';

import { answer, invite, person, viewer } from './support.ts';

export const PASSWORD = 'a made-up pass phrase';

export interface Who {
  readonly name: string;
  readonly email: string;
}

const BEN: Who = { name: 'Ben Shah', email: 'ben.shah@example.com' };

interface Refusal {
  readonly status?: number;
  readonly code: string;
  readonly fields?: readonly { readonly field: string; readonly rule: string }[];
}

/** Answers one REST call with a refusal, or holds it for ever. */
export async function refuse(page: Page, path: string, refusal: Refusal | 'never'): Promise<void> {
  await page.route(`**/api/v1${path}`, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    if (refusal === 'never') return undefined;
    const { status = 400, code, fields = [] } = refusal;
    return route.fulfill({ status, json: { code, message: 'made up', requestId: 'made-up', fields } });
  });
}

export async function signIn(page: Page): Promise<void> {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.goto('/sign-in');
  await expect(page.getByRole('textbox', { name: 'E-mail' })).toBeVisible();
}

export async function fillSignIn(page: Page, who: Who = BEN): Promise<void> {
  await page.getByRole('textbox', { name: 'E-mail' }).fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Password', { exact: true }).press('Enter');
}

async function otherWays(page: Page): Promise<void> {
  await signIn(page);
  await page.getByRole('button', { name: /^Forgot your password/u }).click();
  await expect(page.getByRole('textbox', { name: 'Code from the other device' })).toBeVisible();
}

async function ownerCode(page: Page): Promise<void> {
  await otherWays(page);
  await page.getByRole('button', { name: 'Sign in with the owner code' }).click();
  await expect(page.getByLabel('Owner code')).toBeVisible();
}

async function ownerDetails(page: Page): Promise<void> {
  await ownerCode(page);
  await refuse(page, '/owner/session', { status: 409, code: 'OWNER_DETAILS_NEEDED' });
  await page.getByLabel('Owner code').fill('made-up-owner-code-000');
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).press('Enter');
  await expect(page.getByRole('textbox', { name: 'Your name' })).toBeVisible();
}

type Kind = 'class' | 'personal' | 'sign_in';

async function join(page: Page, kind: Kind, who: Who = BEN): Promise<void> {
  await new FakeApi(page, { who: 'nobody' }).start();
  const isKnown = kind !== 'class';
  await page.route('**/api/v1/invites/look', async (route) =>
    route.fulfill({ json: { kind, displayName: isKnown ? who.name : null, email: isKnown ? who.email : null } }),
  );
  await page.goto('/join#made-up-token');
  await expect(page.getByLabel(kind === 'sign_in' ? 'New password' : 'Password', { exact: true })).toBeVisible();
}

async function sendJoin(page: Page, kind: Kind, who: Who = BEN): Promise<void> {
  if (kind === 'class') {
    await page.getByRole('textbox', { name: 'Your name' }).fill(who.name);
    await page.getByRole('textbox', { name: 'E-mail' }).fill(who.email);
  }
  const password = page.getByLabel(kind === 'sign_in' ? 'New password' : 'Password', { exact: true });
  await password.fill(PASSWORD);
  await password.press('Enter');
}

async function joinRefused(page: Page, kind: Kind, refusal: Refusal, who: Who = BEN): Promise<void> {
  await join(page, kind, who);
  await refuse(page, '/invites/accept', refusal);
  await sendJoin(page, kind, who);
  await expect(
    page.getByRole('main').getByRole('alert').or(page.locator('[aria-invalid="true"]')).first(),
  ).toBeVisible();
}

async function linkRefused(page: Page, refusal: Refusal): Promise<void> {
  await new FakeApi(page, { who: 'nobody' }).start();
  await refuse(page, '/invites/look', refusal);
  await page.goto('/join#made-up-token');
  // The data layer may ask again before it gives up.
  await expect(page.getByRole('heading', { name: 'This link did not open' })).toBeVisible({ timeout: 20_000 });
}

export async function settings(page: Page, who: Who = BEN): Promise<FakeApi> {
  const api = new FakeApi(page, { who: 'student' });
  await api.start();
  await answer(page, { Viewer: viewer({ displayName: who.name, email: who.email, role: 'STUDENT' }) });
  await page.goto('/settings');
  await expect(page.getByLabel('Current password', { exact: true })).toBeVisible();
  return api;
}

export async function changePassword(page: Page, next = PASSWORD, repeated = next): Promise<void> {
  await page.getByLabel('Current password', { exact: true }).fill('the old pass phrase');
  await page.getByLabel('New password', { exact: true }).fill(next);
  await page.getByLabel('Repeat it', { exact: true }).fill(repeated);
  await page.getByLabel('Repeat it', { exact: true }).press('Enter');
}

async function deleteDialog(page: Page, who: Who = BEN): Promise<void> {
  await settings(page, who);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function sendDelete(page: Page): Promise<void> {
  const window = page.getByRole('dialog');
  await window.getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await window.getByLabel('Type delete to confirm').fill('delete');
  await window.getByLabel('Type delete to confirm').press('Enter');
}

async function people(page: Page, who: Who = BEN): Promise<void> {
  await new FakeApi(page).start();
  const nodes = [{ ...person(who.name, who.email), emailConfirmed: false }];
  await answer(page, {
    People: { people: { nodes, total: 1, endCursor: null } },
    Invites: { invites: [invite(who.email)] },
  });
  await page.goto('/admin/people');
  await expect(page.getByRole('button', { name: `Actions for ${who.name}` })).toBeVisible();
}

async function explained(page: Page, who: Who = BEN): Promise<void> {
  await people(page, who);
  await page.getByRole('button', { name: `Not confirmed: what this means for ${who.name}` }).click();
  await expect(page.getByText(/^They opened a class link/u)).toBeVisible();
}

async function rowItem(page: Page, item: string, who: Who = BEN): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${who.name}` }).press('Enter');
  await page.getByRole('menuitem', { name: item }).press('Enter');
}

export async function newLink(page: Page, item: string, who: Who = BEN): Promise<void> {
  await people(page, who);
  await rowItem(page, item, who);
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
}

async function classLink(page: Page): Promise<void> {
  await people(page);
  await page.getByRole('radio', { name: 'Class link' }).click();
  await expect(page.getByRole('button', { name: 'Make the class link' })).toBeVisible();
}

export type State = readonly [string, (page: Page, who?: Who) => Promise<unknown>];

export const states: readonly State[] = [
  ['sign in', signIn],
  [
    'sign in with nothing typed',
    async (page) => {
      await signIn(page);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'E-mail' })).toHaveAttribute('aria-invalid', 'true');
    },
  ],
  [
    'sign in refused',
    async (page, who) => {
      await signIn(page);
      await refuse(page, '/session', { status: 401, code: 'WRONG_PASSWORD' });
      await fillSignIn(page, who);
      await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    },
  ],
  [
    'sign in on its way',
    async (page, who) => {
      await signIn(page);
      await refuse(page, '/session', 'never');
      await fillSignIn(page, who);
      await expect(page.getByRole('button', { name: 'Signing in…' })).toBeVisible();
    },
  ],
  ['the other ways in', otherWays],
  [
    'a device code that is refused',
    async (page) => {
      await otherWays(page);
      await refuse(page, '/device-links/redeem', { status: 404, code: 'LINK_UNKNOWN' });
      await page.getByRole('textbox', { name: 'Code from the other device' }).fill('ABCD-EFGH');
      await page.getByRole('textbox', { name: 'Code from the other device' }).press('Enter');
      await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    },
  ],
  ['the owner code', ownerCode],
  ['the owner code, second step', ownerDetails],
  ['a personal invite', async (page, who) => join(page, 'personal', who)],
  ['a class link', async (page, who) => join(page, 'class', who)],
  ['a sign-in link', async (page, who) => join(page, 'sign_in', who)],
  [
    'a class link for an address with another password',
    async (page, who) => joinRefused(page, 'class', { status: 401, code: 'WRONG_PASSWORD' }, who),
  ],
  [
    'a class link that is full',
    async (page, who) => joinRefused(page, 'class', { status: 410, code: 'LINK_USED' }, who),
  ],
  [
    'an invite used meanwhile',
    async (page, who) => joinRefused(page, 'personal', { status: 410, code: 'LINK_USED' }, who),
  ],
  [
    'an invite for a suspended account',
    async (page, who) => joinRefused(page, 'personal', { status: 403, code: 'SUSPENDED' }, who),
  ],
  ['too many tries at joining', async (page) => joinRefused(page, 'class', { status: 429, code: 'TOO_MANY_REQUESTS' })],
  [
    'a password that is too common',
    async (page) =>
      joinRefused(page, 'personal', { code: 'INVALID_INPUT', fields: [{ field: 'password', rule: 'common' }] }),
  ],
  ['a link nobody knows', async (page) => linkRefused(page, { status: 404, code: 'LINK_UNKNOWN' })],
  ['a link that ran out', async (page) => linkRefused(page, { status: 410, code: 'LINK_EXPIRED' })],
  ['a link that could not be looked at', async (page) => linkRefused(page, { status: 500, code: 'INTERNAL' })],
  [
    'a page without a link',
    async (page) => {
      await new FakeApi(page, { who: 'nobody' }).start();
      await page.goto('/join');
      await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
    },
  ],
  [
    'a scanned code',
    async (page) => {
      await new FakeApi(page, { who: 'nobody' }).start();
      await page.goto('/device#ABCD-EFGH');
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    },
  ],
  [
    'a scanned code that no longer works',
    async (page) => {
      await new FakeApi(page, { who: 'nobody' }).start();
      await refuse(page, '/device-links/redeem', { status: 410, code: 'LINK_EXPIRED' });
      await page.goto('/device#ABCD-EFGH');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    },
  ],
  [
    'no code to sign in with',
    async (page) => {
      await new FakeApi(page, { who: 'nobody' }).start();
      await page.goto('/device');
      await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
    },
  ],
  ['settings', async (page, who) => settings(page, who)],
  [
    'a new password that is too common',
    async (page, who) => {
      await settings(page, who);
      await refuse(page, '/password', { code: 'INVALID_INPUT', fields: [{ field: 'newPassword', rule: 'common' }] });
      await changePassword(page);
      await expect(page.getByLabel('New password', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    },
  ],
  [
    'two new passwords that differ',
    async (page, who) => {
      await settings(page, who);
      await changePassword(page, PASSWORD, 'another pass phrase');
      await expect(page.getByRole('region', { name: /^Notifications/u }).getByRole('listitem')).toBeVisible();
    },
  ],
  [
    'a device code on screen',
    async (page, who) => {
      await settings(page, who);
      await page.getByRole('button', { name: 'Show a code' }).click();
      await expect(page.getByText('ABCD-EFGH')).toBeVisible();
    },
  ],
  ['the question about deleting', deleteDialog],
  [
    'a wrong password when deleting',
    async (page, who) => {
      await deleteDialog(page, who);
      await refuse(page, '/account', { status: 401, code: 'WRONG_PASSWORD' });
      await sendDelete(page);
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    },
  ],
  [
    'the only owner deleting',
    async (page, who) => {
      await deleteDialog(page, who);
      await refuse(page, '/account', { status: 409, code: 'CONFLICT' });
      await sendDelete(page);
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    },
  ],
  ['a person who is not confirmed', people],
  ['what not confirmed means', explained],
  ['a personal link', async (page, who) => newLink(page, 'Send a personal link', who)],
  ['a new-password link', async (page, who) => newLink(page, 'Make a new-password link', who)],
  ['the class link form', classLink],
];
