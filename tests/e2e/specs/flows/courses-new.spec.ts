// cspell:words مرحبا -- made-up, hostile or right to left input.
import { type Page, test } from '@playwright/test';
import { z } from 'zod';

import { ask, carryOut, isMovedTo, makeCourse, must, patient as expect, unique, openOwner } from './course-helpers.ts';
import { gate, onOperation } from './helpers.ts';

test.describe.configure({ timeout: 90_000 });

const ZERO_WIDTH = '\u{200B}';
const managed = z.array(z.object({ id: z.string(), name: z.string() }));
const named = async (page: Page, name: string) => {
  const courses = await must(page, 'ManagedCourses', {}, managed);
  return courses.filter((course) => course.name === name);
};

async function openForm(page: Page, name: string, short: string): Promise<void> {
  await page.goto('/admin/courses');
  await page.getByRole('button', { name: 'New course' }).click();
  await page.getByLabel('Course name').fill(name);
  await page.getByRole('combobox', { name: 'Subject', exact: true }).click();
  await page.getByRole('option', { name: 'A new subject', exact: true }).click();
  await page.getByLabel('Subject name').fill(name.slice(0, 80));
  await page.getByLabel('Short code, such as OS').fill(short);
}

const make = (page: Page) => page.getByRole('button', { name: 'Make the course' });

test('a short code that is taken is said at its field, in any case of letters', async ({ browser }) => {
  const owner = await openOwner(browser);
  const taken = await makeCourse(owner, 'Taken');
  const next = unique('Second');
  await openForm(owner, next.name, taken.short.toLowerCase());
  await make(owner).click();
  await expect(owner.getByText('Choose only one of the two, or a name that nothing else has.')).toBeVisible();
  await expect(owner.getByLabel('Course name')).toHaveValue(next.name);
  expect(await named(owner, next.name)).toEqual([]);
});

test('a name of nothing but spaces or hidden characters makes nothing', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { short } = unique('Blank');
  await openForm(owner, ' '.repeat(5), short);
  await make(owner).click();
  await expect(owner.getByText('Fill this in.').first()).toBeVisible();
  await owner.getByLabel('Course name').fill('Algebra‮ cba');
  await owner.getByLabel('Subject name').fill('Algebra');
  await make(owner).click();
  await expect(owner.getByText('This has a hidden character in it', { exact: false })).toBeVisible();
  const { errors } = await ask(owner, 'CreateCourse', {
    input: { name: ZERO_WIDTH.repeat(2), colour: '#000000', newSubject: { name: 'x', short } },
  });
  expect(errors?.[0]?.extensions.code).toBe('INVALID_INPUT');
});

test('the longest name, with emoji, right to left and script, is kept as typed and fits a phone', async ({
  browser,
}) => {
  const owner = await openOwner(browser);
  const { name: tag, short } = unique('Long');
  const start = `<img src=x onerror=alert(1)> مرحبا 👩🏽‍💻 ${tag} `;
  const name = start + 'W'.repeat(200 - start.replaceAll(/[\u{10000}-\u{10FFFF}]/gu, '_').length);
  await openForm(owner, name, short);
  await make(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  await expect(owner.getByRole('heading', { name })).toBeVisible();
  await owner.setViewportSize({ width: 360, height: 740 });
  const overflow = await owner.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('Enter held down and two clicks make one course', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { name, short } = unique('Twice');
  await openForm(owner, name, short);
  const held = gate();
  let sent = 0;
  await onOperation(owner, 'CreateCourse', async (route) => {
    sent += 1;
    await held.opened;
    await route.fallback();
  });
  await owner.getByLabel('Course name').press('Enter');
  await owner.getByLabel('Course name').press('Enter');
  await owner.getByLabel('Course name').press('Enter');
  await owner.getByRole('button', { name: 'Working…' }).click({ force: true });
  held.open();
  await owner.waitForURL('**/admin/courses/view?**');
  expect(sent).toBe(1);
  expect(await named(owner, name)).toHaveLength(1);
});

test('an answer lost after the course was made leads to that course', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { name, short } = unique('Lost');
  await openForm(owner, name, short);
  await onOperation(owner, 'CreateCourse', async (route) => {
    await carryOut(route);
    await route.abort();
  });
  await make(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  expect(await named(owner, name)).toHaveLength(1);
});

test('offline, then online, makes one course', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { name, short } = unique('Offline');
  await openForm(owner, name, short);
  let isOffline = true;
  await owner.route('**/api/graphql', async (route) => (isOffline ? route.abort() : route.fallback()));
  await make(owner).click();
  await expect(owner.getByText('We cannot tell yet whether it was saved.', { exact: false })).toBeVisible();
  await expect(owner.getByLabel('Course name')).toHaveValue(name);
  isOffline = false;
  await make(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  expect(await named(owner, name)).toHaveLength(1);
});

test('a session that ends while the form is filled in makes nothing and asks to sign in', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { name, short } = unique('Ended');
  await openForm(owner, name, short);
  const cookies = await owner.context().cookies();
  await owner.context().clearCookies();
  await make(owner).click();
  await owner.waitForURL('**/sign-in**');
  // In a second page: the first is still on its way to the sign-in page.
  await owner.context().addCookies(cookies);
  const again = await owner.context().newPage();
  await again.goto('/admin/courses');
  expect(await named(again, name)).toEqual([]);
});

test('leaving in the middle of making does not throw the person somewhere later', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { name, short } = unique('Away');
  await openForm(owner, name, short);
  const held = gate();
  await onOperation(owner, 'CreateCourse', async (route) => {
    await held.opened;
    await route.fallback();
  });
  await make(owner).click();
  await owner.getByRole('link', { name: 'People', exact: true }).first().click();
  const stay = owner.getByRole('alertdialog').or(owner.getByRole('dialog'));
  await stay.getByRole('button', { name: /leave/iu }).click();
  await owner.waitForURL('**/admin/people');
  held.open();
  expect(await isMovedTo(owner, /\/admin\/courses\/view/u)).toBe(false);
});

test('Back in the middle of making does not throw the person into the new course', async ({ browser }) => {
  const owner = await openOwner(browser);
  const { name, short } = unique('Back');
  await owner.getByRole('link', { name: 'Courses', exact: true }).first().click();
  await owner.getByRole('button', { name: 'New course' }).click();
  await owner.getByLabel('Course name').fill(name);
  await owner.getByRole('combobox', { name: 'Subject', exact: true }).click();
  await owner.getByRole('option', { name: 'A new subject', exact: true }).click();
  await owner.getByLabel('Subject name').fill(name);
  await owner.getByLabel('Short code, such as OS').fill(short);
  const held = gate();
  await onOperation(owner, 'CreateCourse', async (route) => {
    await held.opened;
    await route.fallback();
  });
  await make(owner).click();
  await owner.goBack();
  await owner.waitForURL('**/admin/people');
  held.open();
  expect(await isMovedTo(owner, /\/admin\/courses\/view/u)).toBe(false);
});

test('addresses with no or a wrong course id say that there is nothing there', async ({ browser }) => {
  const owner = await openOwner(browser);
  for (const address of [
    '/admin/courses/view',
    '/admin/courses/view?id=nothing_here',
    '/admin/courses/view?id=<script>alert(1)</script>&tab=material',
    '/admin/courses/syllabus',
    '/admin/courses/syllabus?subject=nothing_here',
    '/classroom/material',
    '/classroom/material?id=not-a-uuid',
    '/classroom/material?id=00000000-0000-0000-0000-000000000000',
  ]) {
    await owner.goto(address);
    await expect(
      owner.getByRole('heading', { name: /not found|does not exist|no page/iu }).first(),
      address,
    ).toBeVisible();
  }
});
