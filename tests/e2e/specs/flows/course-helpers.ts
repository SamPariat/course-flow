import { readFileSync } from 'node:fs';

import { type Browser, expect, type Page, type Route } from '@playwright/test';
import { z } from 'zod';

import { OWNER_STATE } from '../../src/owner.ts';

import { join, openContext, RUN } from './helpers.ts';

/** The API takes saved operations only, so the hashes are read from what the website was generated with. */
const DOCUMENTS = readFileSync(
  new URL('../../../../apps/web/src/shared/graphql/documents.gen.ts', import.meta.url),
  'utf8',
);
const HASHES = new Map(
  Array.from(DOCUMENTS.matchAll(/hash: '([0-9a-f]{64})',\s+name: '(\w+)'/gu), ([, hash = '', name = '']) => [
    name,
    hash,
  ]),
);

const answer = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z.array(z.object({ extensions: z.object({ code: z.string() }) })).optional(),
});

/** One operation, in the person's session and from their page, without anything of the page's own. */
export async function ask(page: Page, name: string, variables: object): Promise<z.infer<typeof answer>> {
  const body = {
    operationName: name,
    variables,
    extensions: { persistedQuery: { version: 1, sha256Hash: HASHES.get(name) } },
  };
  const text = await page.evaluate(async (sent) => {
    const response = await fetch('/api/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: sent,
    });
    return response.text();
  }, JSON.stringify(body));
  return answer.parse(JSON.parse(text));
}

/** The same, for what has to work: it answers with the data of the operation's one field. */
export async function must<Shape extends z.ZodType>(
  page: Page,
  name: string,
  variables: object,
  shape: Shape,
): Promise<z.infer<Shape>> {
  const { data, errors } = await ask(page, name, variables);
  expect(errors, name).toBeUndefined();
  return shape.parse(Object.values(data ?? {})[0]);
}

const made: string[] = [];
/** A name and a short code that no other test, run or tester has. */
export function unique(what: string): { name: string; short: string } {
  made.push(what);
  const tag = `${RUN}${String(made.length)}`;
  return { name: `${what} ${tag}`, short: `${RUN.slice(-7)}${String(made.length)}`.toUpperCase() };
}

export interface Course {
  readonly id: string;
  readonly name: string;
  readonly subjectId: string;
  readonly short: string;
}

const courseShape = z.object({ id: z.string(), subject: z.object({ id: z.string() }) });

/** A course with a subject of its own. */
export async function makeCourse(owner: Page, what: string): Promise<Course> {
  const { name, short } = unique(what);
  const input = { name, colour: '#338ced', visibility: 'ASSIGNED', newSubject: { name, short } };
  const course = await must(owner, 'CreateCourse', { input }, courseShape);
  return { id: course.id, name, short, subjectId: course.subject.id };
}

const versionShape = z.object({ version: z.number() });

/** The syllabus from a text, on top of `baseVersion`. */
export async function importText(owner: Page, course: Course, text: string, baseVersion = 0): Promise<number> {
  const input = { subjectId: course.subjectId, baseVersion, text, mode: 'LINES' };
  const { version } = await must(owner, 'ImportSyllabus', { input }, versionShape);
  return version;
}

const syllabusShape = z.object({
  version: z.number(),
  units: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      title: z.string(),
      topics: z.array(z.object({ id: z.string(), title: z.string() })),
    }),
  ),
});

export async function syllabusOf(page: Page, course: Course) {
  return must(page, 'Syllabus', { subjectId: course.subjectId }, syllabusShape);
}

export async function change(owner: Page, course: Course, baseVersion: number, made_: object): Promise<number> {
  const variables = { subjectId: course.subjectId, baseVersion, change: made_ };
  const { version } = await must(owner, 'ChangeSyllabus', variables, versionShape);
  return version;
}

const idShape = z.object({ id: z.string() });

/** A published note or link. */
export async function addMaterial(
  owner: Page,
  course: Course,
  content: { title: string; markdown?: string; url?: string },
  isPublished = true,
): Promise<string> {
  const kind = content.url === undefined ? 'NOTE' : 'PDF';
  const { id } = await must(owner, 'AddMaterial', { input: { courseId: course.id, kind, ...content } }, idShape);
  if (isPublished) await must(owner, 'SetMaterialPublished', { id, published: true }, idShape);
  return id;
}

export interface Member {
  readonly page: Page;
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

const peopleShape = z.object({ nodes: z.array(z.object({ id: z.string() })) });

/** A new person who has joined, in a browser of their own. */
export async function member(browser: Browser, owner: Page): Promise<Member> {
  const { name, short } = unique('Pat');
  const email = `${short.toLowerCase()}@example.com`;
  const page = await join(browser, owner, email, name);
  const { nodes } = await must(owner, 'People', { search: email, first: 1 }, peopleShape);
  return { page, id: z.string().parse(nodes[0]?.id), name, email };
}

export async function give(owner: Page, course: Course, person: Member): Promise<void> {
  await must(owner, 'GiveCourse', { courseId: course.id, personIds: [person.id] }, idShape);
}

export async function setEditor(
  owner: Page,
  course: Course,
  person: Member,
  switches: { material: boolean; tests: boolean; grades: boolean },
): Promise<void> {
  await must(owner, 'SetCourseEditor', { input: { courseId: course.id, personId: person.id, ...switches } }, idShape);
}

/** The whole computer shares one allowance of requests, so an answer can be some seconds late. */
export const patient = expect.configure({ timeout: 20_000 });

/** The owner, on the page where people are invited from, with the patience a busy computer needs. */
export async function openOwner(browser: Browser): Promise<Page> {
  const page = await openContext(browser, OWNER_STATE);
  await page.goto('/admin/people');
  await patient(page.getByRole('heading', { level: 2, name: 'People', exact: true })).toBeVisible();
  return page;
}

/**
 * For a lost answer: the API gets the request and carries it out. A test's own route comes before the one that sends a
 * refused request again, so that is done here too.
 */
export async function carryOut(route: Route): Promise<void> {
  let response = await route.fetch();
  for (let tries = 0; response.status() === 429 && tries < 15; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    response = await route.fetch();
  }
}

/**
 * Whether the page is moved to such an address within a few seconds. For a move that must not happen: nothing on the
 * screen says that the page is done deciding.
 */
export async function isMovedTo(page: Page, address: RegExp): Promise<boolean> {
  try {
    await page.waitForURL(address, { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}
