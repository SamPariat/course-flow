// cspell:words Phong
import { expect, type Page, test } from '@playwright/test';

import { expectSound, PHONE } from '../src/checks.ts';

import { join, openAsOwner, RUN } from './flows/helpers.ts';

const COURSE = `Computer Graphics ${RUN}`;
const SHORT = RUN.slice(-6).toUpperCase();
const SYLLABUS =
  'Unit 1: Drawing lines (6 hours)\nBresenham’s algorithm\nAnti-aliasing\n\nUnit 2: Shading\nPhong model\n';
const NOTE = '# Week 1\n\nA line has $y = mx + c$.\n\n<script>document.title = "taken"</script>\n';

async function choose(page: Page, field: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: field, exact: true }).click();
  await page.getByRole('listbox').getByRole('option', { name: option, exact: true }).click();
}

test('a new course reaches the student it is given to, with its syllabus, note and link', async ({ browser }) => {
  test.setTimeout(45_000);
  const owner = await openAsOwner(browser);
  const email = `reader-${RUN}@example.com`;
  const student = await join(browser, owner, email, `Reader ${RUN}`);

  await owner.goto('/admin/courses');
  await owner.getByRole('button', { name: 'New course' }).click();
  await owner.getByLabel('Course name').fill(COURSE);
  await choose(owner, 'Subject', 'A new subject');
  await owner.getByLabel('Subject name').fill(COURSE);
  await owner.getByLabel('Short code, such as OS').fill(SHORT);
  await expectSound(owner);
  await owner.getByRole('button', { name: 'Make the course' }).click();
  await owner.waitForURL('**/admin/courses/view?**');
  await expect(owner.getByRole('heading', { name: COURSE })).toBeVisible();
  await expectSound(owner);

  await test.step('the syllabus is imported', async () => {
    await owner.getByRole('link', { name: 'Syllabus', exact: true }).click();
    await owner.getByRole('link', { name: 'Paste or upload a syllabus' }).click();
    await owner.getByLabel('Syllabus text').fill(SYLLABUS);
    await expect(owner.getByRole('region', { name: 'What will be imported' })).toContainText(
      '2 units, 3 topics and 0 subtopics.',
    );
    await expectSound(owner);
    await owner.getByRole('button', { name: 'Import syllabus' }).click();
    await owner.waitForURL('**/admin/courses/view?**');
    await expect(owner.getByText('Bresenham’s algorithm')).toBeVisible();
    await expectSound(owner);
  });

  await test.step('a note and a link are added and published', async () => {
    await owner.getByRole('link', { name: 'Material', exact: true }).click();
    await owner.getByRole('button', { name: 'Add a note' }).click();
    await owner.getByLabel('Title').fill('Lines');
    await owner.getByLabel('Text, in Markdown').fill(NOTE);
    await owner.getByRole('button', { name: 'Add as a draft' }).click();
    await owner.getByRole('button', { name: 'Publish Lines' }).click();
    await owner.getByRole('button', { name: 'Add a link' }).click();
    await owner.getByLabel('Title').fill('Slides on shading');
    await owner.getByLabel('Address').fill('https://example.com/shading');
    await expectSound(owner);
    await owner.getByRole('button', { name: 'Add as a draft' }).click();
    await owner.getByRole('button', { name: 'Publish Slides on shading' }).click();
    await expect(owner.getByRole('button', { name: 'Unpublish Slides on shading' })).toBeVisible();
    await expectSound(owner);
  });

  await student.setViewportSize(PHONE);
  await student.goto('/classroom?tab=library');
  await expect(student.getByRole('heading', { name: 'Course Classroom' })).toBeVisible();
  await expect(student.getByText('Lines', { exact: true })).toHaveCount(0);

  await test.step('it is given to the student', async () => {
    await owner.getByRole('link', { name: 'People', exact: true }).last().click();
    await owner.getByLabel('Find people to give it to').fill(email);
    await owner.getByRole('checkbox', { name: new RegExp(`Reader ${RUN}`, 'u') }).check();
    await owner.getByRole('button', { name: 'Give the course to 1 person' }).click();
    await expect(owner.getByText('1 person was given the course')).toBeVisible();
    await expectSound(owner);
  });

  await student.reload();
  await expect(student.getByRole('link', { name: /Slides on shading/u })).toHaveAttribute('rel', /noopener/u);
  await expectSound(student);
  await student.getByRole('link', { name: /^Lines/u }).click();
  await expect(student.getByRole('heading', { name: 'Week 1' })).toBeVisible();
  await expect(student.locator('.katex')).toBeVisible();
  await expect(student).not.toHaveTitle('taken');
  await choose(student, 'Status of Lines', 'Completed');
  await expectSound(student);
  await student.reload();
  await expect(student.getByRole('combobox', { name: 'Status of Lines' })).toHaveText('Completed');
});
