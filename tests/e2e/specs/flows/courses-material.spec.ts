// cspell:words mple includegraphics مرحبا -- made-up, hostile or right to left input.
import { type Page, test } from '@playwright/test';
import { z } from 'zod';

import {
  addMaterial,
  ask,
  carryOut,
  type Course,
  makeCourse,
  must,
  openOwner,
  patient as expect,
} from './course-helpers.ts';
import { gate, onOperation } from './helpers.ts';

test.describe.configure({ timeout: 90_000 });

const rows = z.array(
  z.object({ id: z.string(), title: z.string(), published: z.boolean(), url: z.string().nullable() }),
);
const materialOf = async (page: Page, course: Course) =>
  must(page, 'CourseMaterial', { courseId: course.id, deleted: false }, rows);
const itemShape = z.object({ markdown: z.string().nullable(), title: z.string() });
const itemOf = async (page: Page, id: string) => must(page, 'MaterialItem', { id }, itemShape);

async function openMaterial(page: Page, course: Course): Promise<void> {
  await page.goto(`/admin/courses/view?id=${course.id}&tab=material`);
  await expect(page.getByRole('button', { name: 'Add a note' })).toBeVisible();
}

async function newNote(page: Page, title: string, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Text, in Markdown').fill(text);
}

const addDraft = (page: Page) => page.getByRole('button', { name: 'Add as a draft' });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const question = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));

test('only https addresses without a name or password are taken', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Addresses');
  await openMaterial(owner, course);
  await owner.getByRole('button', { name: 'Add a link' }).click();
  await owner.getByLabel('Title', { exact: true }).fill('A link');
  for (const address of [
    'javascript:alert(1)',
    'data:text/html,<p>x</p>',
    // eslint-disable-next-line unicorn/prefer-https -- The point is that it is refused.
    'http://example.com/a',
    'example.com/a',
    'https://ana:secret@example.com/a',
    'https://',
    'https://exa mple.com/a',
    `https://example.com/${'a'.repeat(4980)}`,
  ]) {
    await owner.getByLabel('Address').fill(address);
    await addDraft(owner).click();
    await expect(owner.getByLabel('Address'), address.slice(0, 40)).toHaveAttribute('aria-invalid', 'true');
    const input = { courseId: course.id, kind: 'PDF', title: 'x', url: address };
    const { errors } = await ask(owner, 'AddMaterial', { input });
    expect(errors?.[0]?.extensions.code, address.slice(0, 40)).toBe('INVALID_INPUT');
  }
  expect(await materialOf(owner, course)).toEqual([]);
});

test('a note of 100,000 characters is kept and one more is said to be too long', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Long note');
  await openMaterial(owner, course);
  await newNote(owner, 'Long', 'a'.repeat(100_001));
  await addDraft(owner).click();
  await expect(owner.getByText('This is too long.')).toBeVisible();
  await owner.getByLabel('Text, in Markdown').fill('a'.repeat(100_000));
  await addDraft(owner).click();
  await expect(owner.getByRole('status').filter({ hasText: 'was saved' })).toBeVisible();
  expect(await materialOf(owner, course)).toHaveLength(1);
});

test('empty and blank titles and texts are refused at their fields', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Blank note');
  await openMaterial(owner, course);
  await newNote(owner, ' '.repeat(3), ' \n '.repeat(2));
  await addDraft(owner).click();
  await expect(owner.getByText('Fill this in.')).toHaveCount(2);
  expect(await materialOf(owner, course)).toEqual([]);
});

const HOSTILE = [
  '# Hostile',
  '<script>window.taken = 1</script>',
  '<img src="https://pictures.invalid/track.png" alt="tracker">',
  '![second](https://pictures.invalid/second.png)',
  '<form action="https://pictures.invalid/steal"><input name="password" type="password"><button>Sign in</button></form>',
  '<svg onload="window.taken = 2"><image href="https://pictures.invalid/svg.png"/></svg>',
  '<a href="javascript:window.taken=3">press</a> <a href="/admin/people">admin</a>',
  '<div style="position:fixed;inset:0;background:url(https://pictures.invalid/bg.png)">cover</div>',
  '<iframe src="https://pictures.invalid/frame"></iframe> <video poster="https://pictures.invalid/p.png"></video>',
  '<meta http-equiv="refresh" content="0;url=https://pictures.invalid/away">',
  '$\\href{javascript:window.taken=4}{x}$ $\\includegraphics{https://pictures.invalid/tex.png}$',
  '![مرحبا 👩🏽‍💻](https://pictures.invalid/rtl.png)',
].join('\n\n');

test('a hostile note runs nothing, loads nothing unasked and offers no form, to its reader too', async ({
  browser,
}) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Hostile');
  const id = await addMaterial(owner, course, { title: 'Hostile', markdown: HOSTILE });
  const reader = await owner.context().newPage();
  const loaded: string[] = [];
  reader.on('request', (request) => {
    if (request.url().includes('pictures.invalid')) loaded.push(request.url());
  });
  await reader.goto(`/classroom/material?id=${id}`);
  const note = reader.locator('article');
  await expect(note.getByRole('heading', { name: 'Hostile' })).toBeVisible();
  await expect(note.locator('.katex').first()).toBeVisible();
  await expect(note.locator('form, input, iframe, script, video, meta, a[href^="javascript"]')).toHaveCount(0);
  await expect(note.locator('a:not([href^="https://"])')).toHaveCount(0);
  await note.getByText('press').click();
  await reader.waitForLoadState('networkidle');
  expect(await reader.evaluate(() => 'taken' in globalThis)).toBe(false);
  expect(loaded).toEqual([]);
  expect(new URL(reader.url()).pathname).toBe('/classroom/material');
});

test('two people editing one note: the second is told and neither text is lost', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Two editors');
  const id = await addMaterial(owner, course, { title: 'Shared', markdown: 'start' });
  const other = await owner.context().newPage();
  for (const page of [owner, other]) {
    await openMaterial(page, course);
    await page.getByRole('button', { name: 'Edit Shared' }).click();
    await expect(page.getByLabel('Text, in Markdown')).toHaveValue('start');
  }
  await owner.getByLabel('Text, in Markdown').fill('first');
  await other.getByLabel('Text, in Markdown').fill('second');
  await save(owner).click();
  await expect(owner.getByRole('status').filter({ hasText: 'was saved' })).toBeVisible();
  await save(other).click();
  await expect(other.getByText('Somebody else changed this while you were editing.')).toBeVisible();
  await expect(other.getByLabel('Text, in Markdown')).toHaveValue('second');
  expect(await itemOf(owner, id)).toMatchObject({ markdown: 'first' });
});

test('saving a note that somebody deleted says so and keeps the text', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Deleted under');
  const id = await addMaterial(owner, course, { title: 'Going', markdown: 'start' });
  await openMaterial(owner, course);
  await owner.getByRole('button', { name: 'Edit Going' }).click();
  await owner.getByLabel('Text, in Markdown').fill('my long text');
  await must(owner, 'DeleteMaterial', { id }, z.object({ id: z.string() }));
  await save(owner).click();
  await expect(owner.getByText('Somebody else deleted this.', { exact: false })).toBeVisible();
  await expect(owner.getByLabel('Text, in Markdown')).toHaveValue('my long text');
});

test('publishing with two clicks publishes once and leaves it published', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Publish twice');
  await addMaterial(owner, course, { title: 'Draft', markdown: 'x' }, false);
  await openMaterial(owner, course);
  let sent = 0;
  await onOperation(owner, 'SetMaterialPublished', async (route) => {
    sent += 1;
    await route.fallback();
  });
  await owner.getByRole('button', { name: 'Publish Draft' }).dblclick();
  await expect(owner.getByRole('button', { name: 'Unpublish Draft' })).toBeVisible();
  await owner.waitForLoadState('networkidle');
  expect(sent).toBe(1);
  expect(await materialOf(owner, course)).toMatchObject([{ published: true }]);
});

test('moving quickly while an answer hangs keeps the list true', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Moving');
  for (const title of ['A', 'B', 'C']) await addMaterial(owner, course, { title, markdown: title });
  await openMaterial(owner, course);
  const held = gate();
  await onOperation(owner, 'MoveMaterial', async (route) => {
    await held.opened;
    await route.fallback();
  });
  const down = owner.getByRole('button', { name: 'Move A down' });
  await down.click();
  await down.click({ force: true });
  await down.press('Enter');
  held.open();
  await expect(owner.getByRole('listitem').filter({ hasText: /Note/u }).first()).toContainText('B');
  await owner.waitForLoadState('networkidle');
  expect(await materialOf(owner, course)).toMatchObject([{ title: 'B' }, { title: 'A' }, { title: 'C' }]);
});

test('a note whose answer is lost is made once', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Lost note');
  await openMaterial(owner, course);
  await newNote(owner, 'Once', 'x');
  await onOperation(owner, 'AddMaterial', async (route) => {
    await carryOut(route);
    await route.abort();
  });
  await addDraft(owner).click();
  await expect(owner.getByRole('status').filter({ hasText: 'was saved' })).toBeVisible();
  expect(await materialOf(owner, course)).toHaveLength(1);
});

test('Enter held in the title of a new note makes one note', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Held enter');
  await openMaterial(owner, course);
  await newNote(owner, 'Once', 'x');
  const held = gate();
  let sent = 0;
  await onOperation(owner, 'AddMaterial', async (route) => {
    sent += 1;
    await held.opened;
    await route.fallback();
  });
  const title = owner.getByLabel('Title', { exact: true });
  for (let press = 0; press < 5; press += 1) await title.press('Enter');
  held.open();
  await expect(owner.getByRole('status').filter({ hasText: 'was saved' })).toBeVisible();
  expect(sent).toBe(1);
  expect(await materialOf(owner, course)).toHaveLength(1);
});

test('what was typed is asked about before another tab, link or editor takes it', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Unsaved note');
  await openMaterial(owner, course);
  await newNote(owner, 'Half', 'half written');
  await owner.getByRole('button', { name: 'Add a link' }).click();
  await expect(question(owner)).toContainText('Discard what you typed?');
  await question(owner).getByRole('button', { name: 'Cancel' }).click();
  await owner.getByRole('link', { name: 'All courses' }).click();
  await expect(question(owner)).toContainText(/leave/iu);
  await question(owner).getByRole('button', { name: 'Cancel' }).click();
  // The course's own tabs keep it.
  await owner.getByRole('link', { name: 'Details', exact: true }).click();
  await owner.getByRole('link', { name: 'Material', exact: true }).click();
  await expect(owner.getByLabel('Text, in Markdown')).toHaveValue('half written');
});

test('what was typed in a note survives the browser Back button, or is asked about', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Back note');
  await openMaterial(owner, course);
  await owner.getByRole('link', { name: 'Details', exact: true }).click();
  await owner.getByRole('link', { name: 'Material', exact: true }).click();
  await newNote(owner, 'Half', 'half written');
  await owner.goBack();
  await owner.goForward();
  await expect(owner.getByLabel('Text, in Markdown')).toHaveValue('half written');
});

test('a deleted note can be restored and comes back as a draft', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Restore');
  await addMaterial(owner, course, { title: 'Back again', markdown: 'x' });
  await openMaterial(owner, course);
  await owner.getByRole('button', { name: 'Delete Back again' }).click();
  await question(owner).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(owner.getByText('No material yet.')).toBeVisible();
  await owner
    .getByRole('radio', { name: 'Deleted' })
    .or(owner.getByRole('button', { name: 'Deleted' }))
    .click();
  await owner.getByRole('button', { name: 'Restore Back again' }).click();
  await expect(owner.getByText('Nothing deleted can be brought back.')).toBeVisible();
  expect(await materialOf(owner, course)).toMatchObject([{ title: 'Back again', published: false }]);
});

test('Back out of the course with a note half written asks, or keeps it', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Back out');
  await owner.getByRole('link', { name: 'Courses', exact: true }).first().click();
  await owner.getByRole('link', { name: course.name }).click();
  await owner.getByRole('link', { name: 'Material', exact: true }).click();
  await newNote(owner, 'Half', 'half written');
  const dialogs: string[] = [];
  owner.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.dismiss();
  });
  await owner.goBack();
  await owner.goBack();
  const questions = await question(owner).count();
  if (dialogs.length + questions > 0) return;
  await owner.goForward();
  await owner.goForward();
  await expect(owner.getByRole('button', { name: 'Add a note' })).toBeVisible();
  await expect(owner.getByLabel('Text, in Markdown')).toHaveValue('half written');
});
