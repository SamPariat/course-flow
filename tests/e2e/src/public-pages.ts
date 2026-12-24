import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

export const SITE = 'http://localhost:4300';

const catalogue = fileURLToPath(new URL('../../../data/catalog/', import.meta.url));

function ids(file: string): string[] {
  const entries = z.array(z.object({ id: z.string() })).parse(JSON.parse(readFileSync(catalogue + file, 'utf8')));
  return entries.map(({ id }) => id);
}

/** Every page that a search engine should list. */
export const publicPages = [
  '/',
  '/courses',
  ...ids('courses.json').map((id) => `/courses/${id}`),
  // A syllabus is published under its subject.
  ...ids('subjects.json').map((id) => `/syllabus/${id}`),
];
