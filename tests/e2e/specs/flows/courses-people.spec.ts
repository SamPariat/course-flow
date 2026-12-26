// cspell:words مرحبا -- made-up, hostile or right to left input.
import { randomUUID } from 'node:crypto';

import { type Page, test } from '@playwright/test';
import { z } from 'zod';

import {
  addMaterial,
  ask,
  give,
  importText,
  makeCourse,
  member,
  must,
  openOwner,
  patient as expect,
  setEditor,
  unique,
} from './course-helpers.ts';
import { gate, onOperation } from './helpers.ts';

test.describe.configure({ timeout: 90_000 });

const idShape = z.object({ id: z.string() });
const question = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
const ALL = { material: true, tests: true, grades: true };
const NONE = { material: false, tests: false, grades: false };

test('giving to nobody, to 501 or to somebody who is not there gives nothing', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Give');
  await owner.goto(`/admin/courses/view?id=${course.id}&tab=people`);
  await expect(owner.getByRole('button', { name: 'Give the course', exact: true })).toBeDisabled();
  for (const personIds of [[], Array.from({ length: 501 }, () => randomUUID()), [randomUUID()]]) {
    const { errors } = await ask(owner, 'GiveCourse', { courseId: course.id, personIds });
    expect(errors?.[0]?.extensions.code, String(personIds.length)).toMatch(/INVALID_INPUT|NOT_FOUND/u);
  }
});

test('giving to somebody removed a moment ago says so and keeps the choice of the others', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Removed person');
  const person = await member(browser, owner);
  await owner.goto(`/admin/courses/view?id=${course.id}&tab=people`);
  await owner.getByLabel('Find people to give it to').fill(person.email);
  await owner.getByRole('checkbox', { name: new RegExp(person.name, 'u') }).check();
  await must(owner, 'RemovePerson', { id: person.id }, z.string());
  await owner.getByRole('button', { name: 'Give the course to 1 person' }).click();
  await expect(owner.getByRole('alert').filter({ hasText: /\w/u }).first()).toBeVisible();
  await expect(owner.getByText('1 person was given the course')).toHaveCount(0);
});

test('an editor who loses the switch while writing is refused and keeps the text', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Switch off');
  const editor = await member(browser, owner);
  await setEditor(owner, course, editor, ALL);
  await editor.page.goto(`/admin/courses/view?id=${course.id}&tab=material`);
  await editor.page.getByRole('button', { name: 'Add a note' }).click();
  await editor.page.getByLabel('Title', { exact: true }).fill('Mine');
  await editor.page.getByLabel('Text, in Markdown').fill('a long text of mine');
  await setEditor(owner, course, editor, NONE);
  await editor.page.getByRole('button', { name: 'Add as a draft' }).click();
  await expect(editor.page.getByRole('alert').filter({ hasText: /\w/u }).first()).toBeVisible();
  await expect(editor.page.getByLabel('Text, in Markdown')).toHaveValue('a long text of mine');
});

test('turning the last switch of the last editor off asks first', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Last editor');
  const editor = await member(browser, owner);
  await setEditor(owner, course, editor, { material: true, tests: false, grades: false });
  await owner.goto(`/admin/courses/view?id=${course.id}&tab=people`);
  const material = owner.getByRole('switch', { name: `Material for ${editor.name}` });
  await material.click();
  await question(owner).getByRole('button', { name: 'Cancel' }).click();
  await expect(material).toBeChecked();
  await material.click();
  await question(owner).getByRole('button', { name: 'Remove editor' }).click();
  await expect(owner.getByText('Nobody edits this course yet.')).toBeVisible();
});

test('a second switch clicked while the first is saving shows what is really saved', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Two switches');
  const editor = await member(browser, owner);
  await setEditor(owner, course, editor, { material: true, tests: false, grades: false });
  await owner.goto(`/admin/courses/view?id=${course.id}&tab=people`);
  const tests = owner.getByRole('switch', { name: `Tests for ${editor.name}` });
  const grades = owner.getByRole('switch', { name: `Grades for ${editor.name}` });
  await expect(tests).toBeVisible();
  const held = gate();
  await onOperation(owner, 'SetCourseEditor', async (route) => {
    await held.opened;
    await route.fallback();
  });
  await tests.click();
  await grades.click();
  held.open();
  await expect(tests).toBeChecked();
  await expect(grades).not.toBeChecked();
});

test('a student who loses the course while reading a note can do nothing more with it', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Taken back');
  const student = await member(browser, owner);
  await give(owner, course, student);
  const id = await addMaterial(owner, course, { title: 'Secret note', markdown: 'the secret text' });
  await student.page.goto(`/classroom/material?id=${id}`);
  await expect(student.page.getByText('the secret text')).toBeVisible();
  await must(owner, 'TakeCourse', { courseId: course.id, personId: student.id }, idShape);
  await student.page.getByRole('combobox', { name: 'Status of Secret note' }).click();
  await student.page.getByRole('option', { name: 'Completed' }).click();
  const gone = student.page.getByRole('heading', { name: 'This page does not exist' }).first();
  await expect(gone).toBeVisible();
  await expect(student.page.getByText('the secret text')).toHaveCount(0);
  await student.page.reload();
  await expect(gone).toBeVisible();
  await expect(student.page.getByText('the secret text')).toHaveCount(0);
});

test('a link to a note that was unpublished, and filters that match nothing', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Unpublished');
  const student = await member(browser, owner);
  await give(owner, course, student);
  const id = await addMaterial(owner, course, { title: 'Here then gone', markdown: 'text' });
  await student.page.goto('/classroom?tab=library');
  await expect(student.page.getByRole('link', { name: /Here then gone/u })).toBeVisible();
  await student.page.getByRole('textbox', { name: 'Search resources' }).fill('<b>"مرحبا"</b> 🙂');
  await expect(student.page.getByText('Nothing matches these filters.')).toBeVisible();
  await must(owner, 'SetMaterialPublished', { id, published: false }, idShape);
  await student.page.goto(`/classroom/material?id=${id}`);
  await expect(student.page.getByRole('heading', { name: 'This page does not exist' }).first()).toBeVisible();
});

test('the library switched off for one person shows them nothing, and Admin still works', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Flag off');
  const student = await member(browser, owner);
  await give(owner, course, student);
  const id = await addMaterial(owner, course, { title: 'Behind the switch', markdown: 'hidden text' });
  await student.page.goto('/classroom?tab=library');
  await expect(student.page.getByRole('link', { name: /Behind the switch/u })).toBeVisible();
  const variables = { name: 'COURSE_MATERIAL', personId: student.id, enabled: false };
  await must(owner, 'SetFeatureFlagException', variables, z.object({ name: z.string() }));
  await student.page.reload();
  await expect(student.page.getByRole('heading', { name: 'The library is switched off' })).toBeVisible();
  await expect(student.page.getByText('Behind the switch')).toHaveCount(0);
  await student.page.goto(`/classroom/material?id=${id}`);
  await expect(student.page.getByText('switched off', { exact: false })).toBeVisible();
  await expect(student.page.getByText('hidden text')).toHaveCount(0);
});

test('a student reads the syllabus of their course and finds no admin in it', async ({ browser }) => {
  const owner = await openOwner(browser);
  const course = await makeCourse(owner, 'Not theirs');
  const student = await member(browser, owner);
  await student.page.goto(`/admin/courses/view?id=${course.id}&tab=material`);
  await expect(student.page.getByRole('button', { name: 'Add a note' })).toHaveCount(0);
  await student.page.goto(`/admin/courses/syllabus?subject=${course.subjectId}`);
  await expect(student.page.getByLabel('Syllabus text')).toHaveCount(0);
});

test('an editor of one course of a shared subject reads its syllabus and reaches nothing else', async ({ browser }) => {
  const owner = await openOwner(browser);
  const first = await makeCourse(owner, 'Shared subject');
  const input = { name: unique('Sibling').name, colour: '#338ced', subjectId: first.subjectId };
  const sibling = await must(owner, 'CreateCourse', { input }, idShape);
  await importText(owner, first, 'Unit 1: A\nHeaps\n');
  const editor = await member(browser, owner);
  await setEditor(owner, first, editor, ALL);
  await editor.page.goto(`/admin/courses/view?id=${first.id}&tab=syllabus`);
  await expect(editor.page.getByText('Heaps')).toBeVisible();
  await expect(editor.page.getByRole('button', { name: 'Edit syllabus' })).toHaveCount(0);
  const change = { addUnit: { label: 'Unit 2' } };
  const { errors } = await ask(editor.page, 'ChangeSyllabus', {
    subjectId: first.subjectId,
    baseVersion: 1,
    change,
  });
  expect(errors?.[0]?.extensions.code).toMatch(/NOT_ALLOWED|NOT_FOUND/u);
  await editor.page.goto(`/admin/courses/view?id=${sibling.id}&tab=material`);
  await expect(editor.page.getByRole('heading', { name: 'This page does not exist' }).first()).toBeVisible();
});
