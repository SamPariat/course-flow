// cspell:words مرحبا -- made-up, hostile or right to left input.
import { type Page, test } from '@playwright/test';

import {
  carryOut,
  change,
  type Course,
  importText,
  makeCourse,
  member,
  openOwner,
  patient as expect,
  setEditor,
  syllabusOf,
} from './course-helpers.ts';
import { gate, onOperation } from './helpers.ts';

test.describe.configure({ timeout: 90_000 });

const TEXT = 'Unit 1: Graphs\nBreadth first search\nDepth first search\n';

const tabAddress = (course: Course) => `/admin/courses/view?id=${course.id}&tab=syllabus`;

async function withSyllabus(owner: Page, what: string, text = TEXT): Promise<Course> {
  const course = await makeCourse(owner, what);
  await importText(owner, course, text);
  return course;
}

async function openEditor(page: Page, course: Course): Promise<void> {
  await page.goto(tabAddress(course));
  await page.getByRole('button', { name: 'Edit syllabus' }).click();
}

const titles = (page: Page) => page.getByRole('textbox', { name: 'Topic title', exact: true });
async function topicsOf(page: Page, course: Course): Promise<string[]> {
  const { units } = await syllabusOf(page, course);
  return units.flatMap((unit) => unit.topics.map((topic) => topic.title));
}

async function topicAt(page: Page, course: Course, at: number): Promise<string | undefined> {
  const found = await topicsOf(page, course);
  return found[at];
}

async function rename(page: Page, at: number, to: string): Promise<void> {
  await titles(page).nth(at).fill(to);
  await titles(page).nth(at).press('Enter');
}

async function addTopic(page: Page, title: string): Promise<void> {
  const field = page.getByRole('textbox', { name: 'Topic title', exact: true }).last();
  await field.fill(title);
  await field.press('Enter');
}

test('quick changes while the first answer hangs are all saved, in order', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Quick');
  await openEditor(owner, course);
  const held = gate();
  let sent = 0;
  await onOperation(owner, 'ChangeSyllabus', async (route) => {
    sent += 1;
    if (sent === 1) await held.opened;
    await route.fallback();
  });
  await rename(owner, 0, 'One');
  await rename(owner, 1, 'Two');
  await owner.getByRole('button', { name: 'Add topic' }).click();
  await addTopic(owner, 'Three');
  await addTopic(owner, 'Four');
  held.open();
  await expect.poll(async () => topicsOf(owner, course)).toEqual(['One', 'Two', 'Three', 'Four']);
});

test('the same title typed again while its first save hangs is saved, with no talk of somebody else', async ({
  browser,
}) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Same twice');
  await openEditor(owner, course);
  const held = gate();
  let sent = 0;
  await onOperation(owner, 'ChangeSyllabus', async (route) => {
    sent += 1;
    if (sent === 1) await held.opened;
    await route.fallback();
  });
  await rename(owner, 0, 'Rough try');
  await rename(owner, 0, 'First try');
  await expect(owner.getByText('Somebody else changed this syllabus', { exact: false })).toHaveCount(0);
  held.open();
  await expect.poll(async () => topicAt(owner, course, 0)).toBe('First try');
});

test('a refused change in the middle is shown with its words and the others are saved', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Refused');
  await openEditor(owner, course);
  let sent = 0;
  const held = gate();
  await onOperation(owner, 'ChangeSyllabus', async (route) => {
    sent += 1;
    if (sent === 1) await held.opened;
    const refusal = { errors: [{ message: 'no', extensions: { code: 'INVALID_INPUT' } }] };
    return sent === 2 ? route.fulfill({ json: refusal }) : route.fallback();
  });
  await rename(owner, 0, 'Kept first');
  await rename(owner, 1, 'Refused words');
  await owner.getByRole('button', { name: 'Add topic' }).click();
  await addTopic(owner, 'Kept third');
  held.open();
  await expect(owner.getByRole('alert').filter({ hasText: 'This was not saved.' })).toContainText('Refused words');
  await expect.poll(async () => topicsOf(owner, course)).toEqual(['Kept first', 'Depth first search', 'Kept third']);
});

test('a lost answer that did arrive is not sent again', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Lost edit');
  await openEditor(owner, course);
  let sent = 0;
  await onOperation(owner, 'ChangeSyllabus', async (route) => {
    sent += 1;
    if (sent !== 1) return route.fallback();
    await carryOut(route);
    return route.abort();
  });
  await owner.getByRole('button', { name: 'Add topic' }).click();
  await addTopic(owner, 'Only once');
  await addTopic(owner, 'Then this');
  await expect
    .poll(async () => topicsOf(owner, course))
    .toEqual(['Breadth first search', 'Depth first search', 'Only once', 'Then this']);
});

test('offline changes are kept and saved on trying again', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Offline edit');
  await openEditor(owner, course);
  let isOffline = true;
  await owner.route('**/api/graphql', async (route) => (isOffline ? route.abort() : route.fallback()));
  await rename(owner, 0, 'Typed offline');
  const banner = owner.getByRole('alert').filter({ hasText: 'Typed offline' });
  await expect(banner).toContainText('could not be read again');
  isOffline = false;
  await banner.getByRole('button', { name: 'Try again' }).click();
  // The first try asks what there is. Nothing was saved, so it is offered to send it.
  await banner.filter({ hasText: 'This was not saved.' }).getByRole('button', { name: 'Try again' }).click();
  await expect.poll(async () => topicAt(owner, course, 0)).toBe('Typed offline');
});

test('a conflict between two windows overwrites nothing and keeps the words', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Conflict');
  await openEditor(owner, course);
  const other = await owner.context().newPage();
  await openEditor(other, course);
  await rename(owner, 0, 'Mine first');
  await expect.poll(async () => topicAt(owner, course, 0)).toBe('Mine first');
  await rename(other, 1, 'Theirs second');
  const banner = other.getByRole('alert').filter({ hasText: 'Somebody else changed this syllabus' });
  // Either the other window heard of the first change and saved on top of it, or it says so and saves nothing.
  await expect
    .poll(async () => (await banner.count()) === 1 || (await topicAt(owner, course, 1)) === 'Theirs second')
    .toBe(true);
  expect(await topicAt(owner, course, 0)).toBe('Mine first');
});

test('typing over a topic that somebody else renamed meanwhile does not undo theirs', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Typed over');
  await openEditor(owner, course);
  await titles(owner).nth(0).fill('Half typ');
  const other = await owner.context().newPage();
  await openEditor(other, course);
  await rename(other, 0, 'Theirs');
  await expect.poll(async () => topicAt(owner, course, 0)).toBe('Theirs');
  await titles(owner).nth(0).press('Enter');
  await expect(owner.getByRole('alert').filter({ hasText: 'Somebody else changed' })).toBeVisible();
  expect(await topicAt(owner, course, 0)).toBe('Theirs');
});

test('another tab of the course is opened with a change not saved: it stays and asks before leaving', async ({
  browser,
}) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Tab change');
  await openEditor(owner, course);
  await owner.route('**/api/graphql', async (route) => route.abort());
  await rename(owner, 0, 'Not saved yet');
  await owner.getByRole('link', { name: 'Material', exact: true }).click();
  await expect(owner.getByRole('link', { name: /Syllabus.*unsaved/u })).toBeVisible();
  await owner.getByRole('link', { name: 'All courses' }).click();
  await expect(owner.getByRole('alertdialog').or(owner.getByRole('dialog'))).toContainText(/leave/iu);
});

test('signing out with a syllabus change not saved says that it will be lost', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Sign out edit');
  // A person of their own, so that the owner of the other tests stays signed in.
  const editor = await member(browser, owner);
  await setEditor(owner, course, editor, { material: true, tests: false, grades: false });
  const person = editor.page;
  await openEditor(person, course);
  await person.route('**/api/graphql', async (route) => route.abort());
  await rename(person, 0, 'Not saved yet');
  await expect(person.getByRole('alert').filter({ hasText: 'Not saved yet' })).toBeVisible();
  const known = editor.email.slice(0, editor.email.indexOf('@'));
  await person.getByRole('button', { name: new RegExp(`${known}|${editor.name}`, 'iu') }).click();
  await person.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(person.getByRole('alertdialog').or(person.getByRole('dialog'))).toContainText(/saved|lost|typed/iu);
});

test('Undo of a merge after somebody else changed the syllabus changes nothing and says why', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Undo late', 'Unit 1: A\nHeaps\nHeaps\nTries\n');
  await owner.goto(tabAddress(course));
  await owner.getByRole('button', { name: 'Merge them, keeping ticks and notes' }).click();
  const undo = owner.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  const { version } = await syllabusOf(owner, course);
  await change(owner, course, version, { addUnit: { label: 'Unit 2', title: 'Theirs' } });
  await undo.click();
  await expect(owner.getByText('Could not undo.', { exact: false }).first()).toBeVisible();
  const { units } = await syllabusOf(owner, course);
  expect(units).toHaveLength(2);
  expect(await topicsOf(owner, course)).toEqual(['Heaps', 'Tries']);
});

test('merging a syllabus that somebody else has changed merges nothing and says why', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Merge late', 'Unit 1: A\nHeaps\nHeaps\nTries\n');
  await owner.goto(tabAddress(course));
  const merge = owner.getByRole('button', { name: 'Merge them, keeping ticks and notes' });
  await expect(merge).toBeVisible();
  await change(owner, course, 1, { addUnit: { label: 'Unit 2', title: 'Theirs' } });
  await merge.click();
  await expect(owner.getByRole('alert').filter({ hasText: 'Somebody else changed this syllabus' })).toBeVisible();
  expect(await topicsOf(owner, course)).toEqual(['Heaps', 'Heaps', 'Tries']);
});

test('topic titles take emoji, script and right to left text, and an empty one goes back', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await withSyllabus(owner, 'Odd titles');
  await openEditor(owner, course);
  const odd = '<script>window.taken=1</script> 👩🏽‍💻 مرحبا';
  await rename(owner, 0, odd);
  await rename(owner, 1, ' '.repeat(5));
  await expect.poll(async () => topicsOf(owner, course)).toEqual([odd, 'Depth first search']);
  await expect(titles(owner).nth(1)).toHaveValue('Depth first search');
});
