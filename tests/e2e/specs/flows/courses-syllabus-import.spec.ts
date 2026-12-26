// cspell:words nمقدمة مقدمة الرسوم nendobj -- made-up, hostile or right to left input.
import { type Page, test } from '@playwright/test';

import {
  carryOut,
  change,
  type Course,
  importText,
  isMovedTo,
  makeCourse,
  openOwner,
  patient as expect,
  syllabusOf,
} from './course-helpers.ts';
import { gate, onOperation } from './helpers.ts';

test.describe.configure({ timeout: 90_000 });

const TEXT = 'Unit 1: Graphs\nBreadth first search\nDepth first search\n';

function manyTopics(topics: number): string {
  const lines = Array.from({ length: topics }, (_, index) => `Topic ${String(index)}`);
  return ['Unit 1: A', ...lines].join('\n');
}

const file = (name: string, text: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

const importAddress = (course: Course) => `/admin/courses/syllabus?subject=${course.subjectId}&course=${course.id}`;

async function openImport(page: Page, course: Course): Promise<void> {
  await page.goto(importAddress(course));
  await expect(page.getByLabel('Syllabus text')).toBeVisible();
}

const preview = (page: Page) => page.getByRole('region', { name: 'What will be imported' });
const importButton = (page: Page) => page.getByRole('button', { name: 'Import syllabus' });
const replaceButton = (page: Page) => page.getByRole('button', { name: 'Replace syllabus' });

test('empty, blank and unit-less texts cannot import nothing by surprise', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Blank text');
  await openImport(owner, course);
  await expect(importButton(owner)).toBeDisabled();
  await owner.getByLabel('Syllabus text').fill('   \n\n\t  ');
  await expect(importButton(owner)).toBeDisabled();
  await owner.getByLabel('Syllabus text').fill('Unit 1: Only a heading\n');
  await expect(preview(owner)).toContainText('No topics');
});

test('200,000 characters are read and one more is refused on the page', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Long text');
  await openImport(owner, course);
  const start = 'Unit 1: A\n';
  const line = `${'x'.repeat(199)}\n`;
  const text = (start + line.repeat(1000)).slice(0, 200_000);
  await owner.getByLabel('Syllabus text').fill(text);
  await expect(preview(owner)).toContainText('x'.repeat(50));
  await expect(importButton(owner)).toBeEnabled();
  await owner.getByLabel('Syllabus text').fill(`${text}y`);
  await expect(preview(owner).getByRole('alert')).toContainText('over 200,000 characters');
  await expect(importButton(owner)).toBeDisabled();
});

test('2,000 topics are read and one more is refused', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Many topics');
  await openImport(owner, course);
  await owner.getByLabel('Syllabus text').fill(manyTopics(2001));
  await expect(preview(owner).getByRole('alert')).toContainText('too large');
  await expect(importButton(owner)).toBeDisabled();
  await owner.getByLabel('Syllabus text').fill(manyTopics(2000));
  await expect(importButton(owner)).toBeEnabled();
  await importButton(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  const syllabus = await syllabusOf(owner, course);
  expect(syllabus.units[0]?.topics).toHaveLength(2000);
});

test('broken JSON, script and right to left text are only ever text', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Odd text');
  await openImport(owner, course);
  await owner.getByLabel('Syllabus text').fill('{"units": [');
  await expect(preview(owner).getByRole('alert')).toContainText('Could not read this text');
  await owner.getByLabel('Syllabus text').fill('{"nope": true}');
  await expect(preview(owner).getByRole('alert')).toContainText('Expected an object with a "units" array');
  await expect(importButton(owner)).toBeDisabled();
  const hostile = '<img src=x onerror="window.taken=1">';
  await owner.getByLabel('Syllabus text').fill(`Unit 1: ${hostile}\nمقدمة في الرسوم\n👩🏽‍💻 emoji\n`);
  await expect(preview(owner)).toContainText(hostile);
  await importButton(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  await expect(owner.getByText('مقدمة في الرسوم')).toBeVisible();
  expect(await owner.evaluate(() => 'taken' in globalThis)).toBe(false);
});

test('a PDF renamed to .txt is not read as a syllabus', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Pdf text');
  await openImport(owner, course);
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /Length 12 >>\nstream\n'),
    Buffer.from([0x78, 0x9c, 0x00, 0x00, 0xff, 0xfe, 0x00, 0x01, 0x8f, 0x00, 0x00, 0x03]),
    Buffer.from('\nendstream\nendobj\n%%EOF\n'),
  ]);
  await owner.getByLabel('Text file').setInputFiles({ name: 'syllabus.txt', mimeType: 'text/plain', buffer: pdf });
  await expect(owner.getByText('Only text files', { exact: false })).toBeVisible();
  await expect(owner.getByLabel('Syllabus text')).toHaveValue('');
});

test('of two files chosen one after the other, the second is the one shown', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Two files');
  await openImport(owner, course);
  const input = owner.getByLabel('Text file');
  await input.setInputFiles(file('first.txt', `Unit 1: First\n${'word\n'.repeat(20_000)}`));
  await input.setInputFiles(file('second.txt', TEXT));
  await expect(preview(owner)).toContainText('Breadth first search');
  await expect(owner.getByLabel('Syllabus text')).toHaveValue(TEXT);
});

test('typing while the preview is on its way shows only the preview of what is there', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Slow preview');
  await openImport(owner, course);
  const held = gate();
  let asked = 0;
  await onOperation(owner, 'PreviewSyllabus', async (route) => {
    asked += 1;
    if (asked === 1) await held.opened;
    await route.fallback();
  });
  await owner.getByLabel('Syllabus text').fill('Unit 1: Old\nOld topic\n');
  await expect.poll(() => asked).toBe(1);
  await owner.getByLabel('Syllabus text').fill(TEXT);
  await expect(preview(owner)).toContainText('Breadth first search');
  held.open();
  await owner.waitForLoadState('networkidle');
  await expect(preview(owner)).toContainText('Breadth first search');
  await expect(preview(owner)).not.toContainText('Old topic');
});

test('two people importing at once: the second is told, and keeps what was added', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Two importers');
  const other = await owner.context().newPage();
  await openImport(owner, course);
  await openImport(other, course);
  await owner.getByLabel('Syllabus text').fill(TEXT);
  await other.getByLabel('Syllabus text').fill('Unit 1: Trees\nHeaps\n');
  await expect(importButton(owner)).toBeEnabled();
  await expect(importButton(other)).toBeEnabled();
  await importButton(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  await importButton(other).click();
  await expect(other.getByRole('alert').filter({ hasText: 'Somebody else changed this syllabus' })).toBeVisible();
  await expect(other.getByLabel('Syllabus text')).toHaveValue('Unit 1: Trees\nHeaps\n');
  expect(await syllabusOf(owner, course)).toMatchObject({ version: 1 });
});

test('replacing a syllabus that somebody else changes while the question is open saves nothing', async ({
  browser,
}) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Changed meanwhile');
  const version = await importText(owner, course, TEXT);
  await openImport(owner, course);
  await owner.getByLabel('Syllabus text').fill('Unit 1: Trees\nHeaps\n');
  await replaceButton(owner).click();
  const question = owner.getByRole('alertdialog').or(owner.getByRole('dialog'));
  await expect(question).toBeVisible();
  const before = await syllabusOf(owner, course);
  await change(owner, course, version, { addUnit: { label: 'Unit 9', title: 'Theirs' } });
  expect(before.version).toBe(version);
  await question.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(owner.getByRole('alert').filter({ hasText: 'Somebody else changed this syllabus' })).toBeVisible();
  const { units } = await syllabusOf(owner, course);
  expect(units.map(({ title }) => title)).toContain('Theirs');
});

test('an import whose answer is lost is found and not done twice', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Lost import');
  await openImport(owner, course);
  await owner.getByLabel('Syllabus text').fill(TEXT);
  await onOperation(owner, 'ImportSyllabus', async (route) => {
    await carryOut(route);
    await route.abort();
  });
  await importButton(owner).click();
  await owner.waitForURL('**/admin/courses/view?**');
  expect(await syllabusOf(owner, course)).toMatchObject({ version: 1 });
});

test('two clicks and Enter on the import button send one import', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Double import');
  await openImport(owner, course);
  await owner.getByLabel('Syllabus text').fill(TEXT);
  let sent = 0;
  const held = gate();
  await onOperation(owner, 'ImportSyllabus', async (route) => {
    sent += 1;
    await held.opened;
    await route.fallback();
  });
  await importButton(owner).dblclick();
  await owner.keyboard.press('Enter');
  held.open();
  await owner.waitForURL('**/admin/courses/view?**');
  expect(sent).toBe(1);
});

test('a reload with a text in the box asks first, and saves nothing by itself', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Reload');
  await openImport(owner, course);
  await owner.getByLabel('Syllabus text').fill(TEXT);
  const asked = owner.waitForEvent('dialog');
  // Never settles when the person stays.
  void owner.evaluate(() => {
    location.reload();
  });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await expect(owner.getByLabel('Syllabus text')).toHaveValue(TEXT);
});

test('Back while the import is on its way does not throw the person back', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Back import');
  await owner.goto(`/admin/courses/view?id=${course.id}&tab=syllabus`);
  await owner.getByRole('link', { name: 'Paste or upload a syllabus' }).click();
  await owner.getByLabel('Syllabus text').fill(TEXT);
  await expect(importButton(owner)).toBeEnabled();
  const held = gate();
  await onOperation(owner, 'ImportSyllabus', async (route) => {
    await held.opened;
    await route.fallback();
  });
  await importButton(owner).click();
  await owner.goBack();
  await owner.waitForURL('**/admin/courses/view?**');
  // The course's own People tab, after the Admin one of the same name.
  await owner.getByRole('link', { name: 'People', exact: true }).last().click();
  await owner.waitForURL('**tab=people');
  held.open();
  expect(await isMovedTo(owner, /tab=syllabus/u)).toBe(false);
});

test('a text for an import survives Back and Forward, until it is given up', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Back text');
  await owner.goto(`/admin/courses/view?id=${course.id}&tab=syllabus`);
  await owner.getByRole('link', { name: 'Paste or upload a syllabus' }).click();
  await owner.getByLabel('Syllabus text').fill(TEXT);
  await owner.goBack();
  await owner.waitForURL('**/admin/courses/view?**');
  await owner.goForward();
  await expect(owner.getByLabel('Syllabus text')).toHaveValue(TEXT);

  await owner.getByRole('link', { name: 'Cancel', exact: true }).click();
  await owner.getByRole('button', { name: 'Leave', exact: true }).click();
  await owner.waitForURL('**/admin/courses/view?**');
  await owner.getByRole('link', { name: 'Paste or upload a syllabus' }).click();
  await expect(owner.getByLabel('Syllabus text')).toHaveValue('');
});
