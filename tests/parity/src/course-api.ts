// The new site's API for the course screens, answered with what the old app holds, so that nothing depends on a database.
import type { Page } from '@playwright/test';

// eslint-disable-next-line import-x/no-relative-packages -- The API's own documents: both apps must hold the same words.
import received from '../../../apps/api/internal/adapters/outbound/received/syllabi.json' with { type: 'json' };

interface Flagged {
  flags?: readonly string[];
}
type Subtopic = Flagged & { readonly id: string; readonly title: string };
type Topic = Flagged & {
  readonly id: string;
  readonly number?: string;
  readonly title: string;
  readonly group?: string;
  readonly subtopics?: readonly Subtopic[];
};
interface Document {
  readonly id: string;
  readonly subjectId: string;
  readonly label: string;
  readonly fileName?: string;
  readonly receivedOn: string;
  readonly format: string;
  readonly meta?: { readonly code?: string };
  readonly method: string;
  readonly rawText: string;
  readonly readings?: readonly string[];
  readonly units: readonly (Flagged & {
    readonly id: string;
    readonly label: string;
    readonly title: string;
    readonly hours?: string;
    readonly topics: readonly Topic[];
  })[];
}

/** The same documents the API loads, which `tools/legacy-export` wrote from the old app. */
const DOCUMENTS: readonly Document[] = received;

const capital = (text: string) => (/^[a-z]{2,}/u.test(text) ? text.charAt(0).toUpperCase() + text.slice(1) : text);

/** A topic's name, as `legacy/src/lib/derive.ts` writes it. */
function nameOf({ title, group = '' }: Topic): string {
  const isPiece = /^[a-z]/u.test(title) || !/\s/u.test(title.trim());
  const heading = capital(group.replace(/^(?:overview of|the) /iu, '').replace(/ concept$/iu, ''));
  const isSaid = title.toLowerCase().includes(heading.toLowerCase().replace(/s$/u, ''));
  return heading !== '' && isPiece && !isSaid ? `${heading}: ${title}` : capital(title);
}

/** The documents have words of their own as flags: the API calls those notes. */
const asFlags = (words: readonly string[] = []) => words.map((text) => ({ code: 'NOTE', text }));

const draftUnits = (document: Document) =>
  document.units.map((unit) => ({
    label: unit.label,
    title: unit.title,
    hours: unit.hours ?? null,
    flags: asFlags(unit.flags),
    topics: unit.topics.map((topic) => ({
      number: topic.number ?? null,
      title: topic.title,
      group: topic.group ?? null,
      flags: asFlags(topic.flags),
      subtopics: (topic.subtopics ?? []).map((subtopic) => ({ title: subtopic.title, flags: asFlags(subtopic.flags) })),
    })),
  }));

/** Topics a unit lists twice: "deadlock prevention" and, under the heading Deadlocks, "prevention". */
function repeatsOf(document: Document) {
  return document.units.flatMap((unit) => {
    const seen = new Map<string, Topic[]>();
    for (const topic of unit.topics) {
      const words = nameOf(topic)
        .toLowerCase()
        .split(/[^a-z]+/u)
        .filter((word) => word !== '')
        .map((word) => word.replace(/s$/u, ''));
      const key = words.toSorted((one, other) => one.localeCompare(other)).join(' ');
      seen.set(key, [...(seen.get(key) ?? []), topic]);
    }
    const repeats = [];
    for (const [first, ...others] of seen.values()) {
      if (first !== undefined && others.length > 0) repeats.push({ keep: { id: first.id, name: nameOf(first) } });
    }
    return repeats;
  });
}

/** A received document as the subject's syllabus, as the old app holds it in a new browser. */
function syllabusOf(document: Document) {
  return {
    version: 1,
    kind: 'RECEIVED',
    label: document.label,
    fileName: document.fileName ?? null,
    code: document.meta?.code ?? null,
    rawText: document.rawText,
    importedAt: '2026-12-20T09:00:00Z',
    updatedAt: '2026-12-20T09:00:00Z',
    editedAfterImport: false,
    units: document.units.map((unit) => ({
      id: unit.id,
      label: unit.label,
      title: unit.title,
      hours: unit.hours ?? null,
      flags: asFlags(unit.flags),
      topics: unit.topics.map((topic) => ({
        id: topic.id,
        number: topic.number ?? null,
        title: topic.title,
        group: topic.group ?? null,
        name: nameOf(topic),
        addedByHand: false,
        flags: asFlags(topic.flags),
        subtopics: (topic.subtopics ?? []).map((subtopic) => ({
          id: subtopic.id,
          title: subtopic.title,
          flags: asFlags(subtopic.flags),
        })),
      })),
    })),
    repeats: repeatsOf(document),
  };
}

const property = (found: unknown, key: string): unknown =>
  typeof found === 'object' && found !== null ? Reflect.get(found, key) : undefined;

/** What was asked: the operation's name and the subject it is about. */
function asked(body: unknown): { readonly name: string; readonly subjectId: unknown } {
  return {
    name: String(property(body, 'operationName')),
    subjectId: property(property(body, 'variables'), 'subjectId'),
  };
}

export interface CourseData {
  /** The subject on the screen. */
  readonly subject: { readonly id: string; readonly name: string; readonly short: string };
  /** What the library holds. */
  readonly library?: readonly object[];
  /** What the API makes of a pasted text. */
  readonly draft?: object;
}

/** The owner signed in, with one course in the subject, whose syllabus is the received document. */
export async function answerCourses(page: Page, { subject, library = [], draft }: CourseData): Promise<void> {
  const viewer = {
    id: 'viewer-1',
    displayName: 'Ana Rao',
    email: 'ana.rao@example.com',
    role: 'OWNER',
    timeZone: 'Asia/Kolkata',
    dayEndsHour: 4,
    features: ['COURSE_MATERIAL'],
    can: { openAdmin: true, managePeople: true, manageFlags: true, manageCourses: true, createCourses: true },
  };
  const full = { ...subject, slot: 1, can: { editSyllabus: true } };
  const course = {
    id: 'course-1',
    name: subject.name,
    colour: '#b34444',
    visibility: 'ASSIGNED',
    subject: full,
    can: { manage: true, editMaterial: true },
  };
  await page.route('**/api/v1/session', async (route) => route.fulfill({ json: { signedIn: true } }));
  await page.route('**/api/graphql', async (route) => {
    const { name: operationName, subjectId } = asked(route.request().postDataJSON());
    const document = DOCUMENTS.find((one) => one.subjectId === subjectId);
    const answers: Readonly<Record<string, object>> = {
      Viewer: { viewer },
      ManagedCourses: { managedCourses: [course] },
      Courses: { courses: [course] },
      Subjects: { subjects: [full] },
      SyllabusSubjects: { courses: [{ id: course.id, subject: full }] },
      Syllabus: { syllabus: document === undefined ? null : syllabusOf(document) },
      ReceivedSyllabi: {
        receivedSyllabi:
          document === undefined
            ? []
            : [
                {
                  id: document.id,
                  label: document.label,
                  fileName: document.fileName ?? null,
                  receivedOn: document.receivedOn,
                  format: document.format.toUpperCase(),
                  code: document.meta?.code ?? null,
                  method: document.method,
                  rawText: document.rawText,
                  readings: document.readings ?? [],
                  units: draftUnits(document),
                },
              ],
      },
      PreviewSyllabus: { previewSyllabus: draft ?? null },
      Library: { library },
    };
    const data = answers[operationName];
    if (data === undefined) throw new Error(`The test has no answer for ${operationName}`);
    return route.fulfill({ json: { data } });
  });
}
