// cspell:words Silberschatz studyhub
// The syllabus screens and the Classroom's Library, against the old app. The pages around them differ on purpose (Admin
// instead of Subjects, one tab that works of four), so each piece is photographed on its own, in both apps, with what
// differs on purpose evened out. Every line that evens something out says why.
import { writeFileSync } from 'node:fs';

import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';

import { Camera } from '../src/camera.ts';
import { Comparison } from '../src/comparison.ts';
import { answerCourses, type CourseData } from '../src/course-api.ts';
import { OLD_APP, SITE } from '../src/places.ts';

const LIMIT = 0.001;
/** Taller than any piece, so that nothing scrolls while it is photographed. */
const TALL = 14_000;
const OS = { id: 'os', name: 'Operating Systems', short: 'OS' };
const IMPORT = '/admin/courses/syllabus?subject=os&course=course-1';
const SYLLABUS_TAB = '/admin/courses/view?id=course-1&tab=syllabus';

interface Piece {
  readonly name: string;
  readonly data?: CourseData;
  /** What the old app has in its storage before it opens. */
  readonly stored?: Readonly<Record<string, unknown>>;
  readonly old: string;
  readonly site: string;
  /** Brings the piece up, evens out what differs on purpose and says which element it is. */
  bring(page: Page, isOld: boolean): Promise<Locator>;
}

const removeAll = async (found: Locator) =>
  found.evaluateAll((all) => {
    for (const one of all) one.remove();
  });
const sayIn = async (found: Locator, words: string) =>
  found.evaluateAll((all, text) => {
    for (const one of all) one.replaceChildren(text);
  }, words);

/* ------------------------------------------------------------------ the import page */

const importBody = (page: Page) => page.locator('div:has(> ol[aria-label="Steps to import"])');
const footer = (page: Page) => importBody(page).locator(':scope > div.sticky');

async function importPage(page: Page, isOld: boolean): Promise<Locator> {
  const body = importBody(page);
  await body.waitFor();
  if (!isOld) {
    // New on purpose (milestone 2): one syllabus is shared by everybody who has the subject, and the page says so.
    await body.locator('h1 + p').evaluate((words) => {
      words.replaceChildren(words.textContent.replace(' Changes reach everyone who has this subject.', ''));
    });
  }
  return body;
}

/** The panels without the footer, which has a test of its own and would lie over them. */
async function withoutFooter(page: Page, isOld: boolean): Promise<Locator> {
  const body = await importPage(page, isOld);
  await removeAll(footer(page));
  return body;
}

const PASTED = [
  'Unit 1: Processes (8 hrs)',
  'Process concept',
  'Threads',
  '',
  'Unit 2: Memory',
  'Paging',
  '',
  'Unit 3: Files',
  '',
  'Textbooks',
  'Silberschatz, Operating System Concepts',
].join('\n');
const topic = (title: string) => ({ number: null, title, group: null, flags: [], subtopics: [] });
/** What the old reader makes of `PASTED`, as the API answers it. */
const DRAFT = {
  mode: 'LINES',
  problem: null,
  splitFromParagraphs: false,
  units: [
    {
      label: 'Unit 1',
      title: 'Processes',
      hours: '8 hrs',
      flags: [],
      topics: [topic('Process concept'), topic('Threads')],
    },
    { label: 'Unit 2', title: 'Memory', hours: null, flags: [], topics: [topic('Paging')] },
    { label: 'Unit 3', title: 'Files', hours: null, flags: [{ code: 'NO_TOPICS', text: null }], topics: [] },
  ],
  skipped: [
    { text: 'Textbooks', reason: 'NOT_CONTENT' },
    { text: 'Silberschatz, Operating System Concepts', reason: 'PART_OF_NOT_CONTENT' },
  ],
};
const WITHOUT_UNITS = '{"chapters": []}';

async function paste(page: Page, text: string, shows: RegExp): Promise<void> {
  await page.getByRole('tab', { name: 'Paste or upload text' }).click();
  await page.getByRole('textbox', { name: 'Syllabus text' }).fill(text);
  await expect(page.getByRole('region', { name: 'What will be imported' })).toContainText(shows);
  await page.getByRole('textbox', { name: 'Syllabus text' }).blur();
}

const importing = { old: '/#/subjects/os/import', site: IMPORT };

const pieces: readonly Piece[] = [
  {
    ...importing,
    name: 'the import page with the received document',
    async bring(page, isOld) {
      return withoutFooter(page, isOld);
    },
  },
  {
    ...importing,
    name: 'a pasted text with its preview',
    data: { subject: OS, draft: DRAFT },
    async bring(page, isOld) {
      await importPage(page, isOld);
      await paste(page, PASTED, /3 units, 3 topics/u);
      return withoutFooter(page, isOld);
    },
  },
  {
    ...importing,
    name: 'a text that cannot be read',
    data: {
      subject: OS,
      draft: { mode: 'JSON', problem: 'JSON_WITHOUT_UNITS', splitFromParagraphs: false, units: [], skipped: [] },
    },
    async bring(page, isOld) {
      await importPage(page, isOld);
      await paste(page, WITHOUT_UNITS, /Expected an object/u);
      return withoutFooter(page, isOld);
    },
  },
  {
    ...importing,
    name: 'the footer of the import page',
    async bring(page, isOld) {
      await importPage(page, isOld);
      // Drawn as a layer of its own because of the blur behind it, and then its letters land a pixel apart by chance.
      await footer(page).evaluate((bar) => {
        bar.style.setProperty('backdrop-filter', 'none');
      });
      return footer(page);
    },
  },
  {
    ...importing,
    name: 'the question before replacing',
    async bring(page) {
      // A window in the middle of the screen is drawn on the screen's own size.
      await page.setViewportSize(test.info().project.use.viewport ?? { width: 1440, height: 900 });
      await page.getByRole('button', { name: 'Replace syllabus' }).click();
      const question = page.getByRole('alertdialog').or(page.getByRole('dialog'));
      await question.getByRole('button', { name: 'Replace' }).waitFor();
      return question;
    },
  },

  /* ---------------------------------------------------------------- the subject's syllabus */
  {
    name: 'the box about repeated topics',
    old: '/#/subjects/os',
    site: SYLLABUS_TAB,
    async bring(page) {
      await page.getByRole('region', { name: 'Repeated topics' }).waitFor();
      return page.getByRole('region', { name: 'Repeated topics' });
    },
  },
  {
    name: 'the list of units',
    old: '/#/subjects/os',
    site: SYLLABUS_TAB,
    async bring(page, isOld) {
      const units = page.getByRole('list', { name: 'Units', exact: true });
      await units.waitFor();
      if (isOld) {
        // Ticks, priorities and lectures belong to the planner and the topic pages, which come with later milestones.
        await removeAll(units.locator('li li select, li li button, li li a[title^="Play"]'));
        await removeAll(units.locator('div > p:has(a)'));
        // A topic has no page of its own yet (part B): its name is words, not a link.
        await units.locator('li li > a').evaluateAll((links) => {
          for (const link of links) {
            const words = document.createElement('span');
            words.setAttribute('class', (link.getAttribute('class') ?? '').replace('hover:underline', ''));
            words.textContent = link.textContent;
            link.replaceWith(words);
          }
        });
        // Hours of lectures and questions done belong to later milestones: a unit says how many topics it has.
        await units.locator('h3 button .num').evaluateAll((lines) => {
          for (const line of lines) {
            const text = line.textContent;
            const count = /of (\d{1,6}) topics? done/u.exec(text)?.[1] ?? /(\d{1,6}) topics?/u.exec(text)?.[1];
            line.replaceChildren(`${count ?? '?'} topics`);
          }
        });
      }
      return units;
    },
  },
  {
    name: 'the editor of the syllabus',
    old: '/#/subjects/os',
    site: SYLLABUS_TAB,
    async bring(page) {
      await page.getByRole('button', { name: 'Edit syllabus' }).click();
      const editor = page.locator('p:has-text("Edits change the syllabus") + div');
      await editor.waitFor();
      // Left out on purpose: the list that moves a topic is being replaced by the shared one.
      await removeAll(editor.locator('[aria-label="Move topic to another unit"]'));
      return editor;
    },
  },
];

/* ------------------------------------------------------------------------ the library */

const courseOfLibrary = (subject: { id: string; name: string; short: string }) => ({
  id: `course-${subject.id}`,
  name: subject.name,
  colour: '#b34444',
  subject,
});
const SUBJECTS = [
  { id: 'daa', name: 'Design and Analysis of Algorithms', short: 'DAA' },
  OS,
  { id: 'adc', name: 'Analog and Digital Communication', short: 'ADC' },
  { id: 'se', name: 'Software Engineering', short: 'SE' },
  { id: 'cn', name: 'Computer Networks', short: 'CN' },
];
const HELD = [
  { id: 'r1', subject: 0, title: 'Recurrences, worked through', kind: 'NOTE', type: 'questions' },
  {
    id: 'r2',
    subject: 1,
    title: 'Scheduling slides with every algorithm of unit two, the waiting times and the Gantt charts drawn out',
    kind: 'PDF',
    type: 'pdf',
    url: 'https://example.com/scheduling.pdf',
  },
  { id: 'r3', subject: 1, title: 'Deadlock notes', kind: 'NOTE', type: 'questions', isDone: true },
  { id: 'r4', subject: 2, title: 'Sampling theorem', kind: 'PDF', type: 'pdf' },
  { id: 'r5', subject: 3, title: 'Process models', kind: 'NOTE', type: 'questions' },
  { id: 'r6', subject: 4, title: 'Sliding window', kind: 'PDF', type: 'pdf', url: 'https://example.com/window.pdf' },
] as const;

const library = HELD.map((held) => ({
  id: held.id,
  kind: held.kind,
  title: held.title,
  url: 'url' in held ? held.url : null,
  updatedAt: '2026-12-20T09:00:00Z',
  status: 'isDone' in held ? 'COMPLETED' : 'NOT_STARTED',
  course: courseOfLibrary(SUBJECTS[held.subject] ?? OS),
}));
const resources = HELD.map((held) => ({
  id: held.id,
  title: held.title,
  type: held.type,
  subjectId: SUBJECTS[held.subject]?.id,
  ...('url' in held && { url: held.url }),
  status: 'isDone' in held ? 'completed' : 'not-started',
  createdAt: '2026-12-20T09:00:00.000Z',
  updatedAt: '2026-12-20T09:00:00.000Z',
}));

const kinds = ['All types', 'Note', 'PDF', 'Slides', 'Image', 'Web page'];
const filled = {
  data: { subject: OS, library },
  // Saved in today's shape, or the old app rewrites it, and with the lecture list it adds by itself marked as added.
  stored: { schema: 2, resources, prefs: { added: ['lectures-adc-gate-academy-2026-12-11'] } },
  old: '/#/classroom?view=library',
  site: '/classroom?tab=library',
} as const;
const empty = {
  old: filled.old,
  site: filled.site,
  stored: { ...filled.stored, resources: [] },
} as const;

async function libraryPage(page: Page): Promise<void> {
  await page.getByRole('heading', { name: 'Course Classroom' }).waitFor();
}

async function header(page: Page, isOld: boolean): Promise<Locator> {
  await libraryPage(page);
  // Playlists, notes and bookmarks are not built yet, so the new tabs cannot count what they hold.
  if (isOld) {
    await removeAll(page.getByRole('tab').filter({ hasNotText: 'Library' }).locator('.num'));
    // The old line under the open tab is placed again only when the row changes size.
    const size = page.viewportSize() ?? { width: 1440, height: TALL };
    const drawn = async () =>
      page.evaluate(async () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await page.setViewportSize({ width: size.width - 40, height: size.height });
    await drawn();
    await page.setViewportSize(size);
    await drawn();
  }
  return page.locator('div.mb-4:has(> h1)');
}

async function rows(page: Page, isOld: boolean): Promise<Locator> {
  await libraryPage(page);
  const list = page.locator('div.space-y-3:has(> section.card)');
  await list.waitFor();
  // Left out on purpose: the list that sets the status is being replaced by the shared one.
  await removeAll(list.locator('[aria-label^="Status of"]'));
  const meta = list.locator('li .flex-wrap.items-center');
  if (isOld) {
    // Course material cannot be changed, bookmarked or deleted by a student.
    await removeAll(list.getByRole('button'));
    // It has no study time, and its kinds are not the old types of one's own resources.
    await removeAll(meta.locator(':scope > :not(:first-child)'));
    await list.locator('h2 .num').evaluateAll((figures) => {
      for (const figure of figures) figure.replaceChildren(figure.textContent.split(' · ', 1).join(''));
    });
  } else {
    // New on purpose (milestone 2): the course's name and the tag "From your course".
    await removeAll(meta.locator(':scope > :not(:first-child)'));
  }
  await sayIn(meta.locator(':scope > :first-child'), 'Kind');
  return list;
}

const classroom: readonly Piece[] = [
  { ...filled, name: 'the header of the Classroom', bring: header },
  {
    ...filled,
    name: 'the filters of the Library',
    async bring(page, isOld) {
      await libraryPage(page);
      const search = page.getByRole('textbox', { name: 'Search resources' });
      await search.waitFor();
      if (isOld) {
        // Course material is not tied to topics, has no videos and has kinds of its own.
        await removeAll(page.locator('select[aria-label="Topic"]'));
        await search.evaluate((field) => {
          field.setAttribute('placeholder', 'Search resources');
        });
        await page.locator('select[aria-label="Type"]').evaluate((select, labels) => {
          select.replaceChildren(...labels.map((label) => new Option(label)));
        }, kinds);
      }
      return page.locator('div:has(> div > input[aria-label="Search resources"])');
    },
  },
  {
    ...filled,
    name: 'the count of the Library',
    async bring(page, isOld) {
      await libraryPage(page);
      const line = page.locator('p:has(> span.num)').filter({ hasText: 'resource' });
      // Course material has no study time.
      if (isOld) {
        await line.evaluate((words) => {
          while (words.childNodes.length > 2) words.lastChild?.remove();
          words.lastChild?.replaceWith(' resources');
        });
      }
      return line;
    },
  },
  { ...filled, name: 'the rows of the Library', bring: rows },
  {
    ...filled,
    name: 'a filter that matches nothing',
    async bring(page) {
      await libraryPage(page);
      await page.getByRole('textbox', { name: 'Search resources' }).fill('zzzz');
      return page.getByText('Nothing matches these filters.');
    },
  },
  {
    ...empty,
    name: 'an empty Library',
    async bring(page, isOld) {
      await libraryPage(page);
      const title = page.getByRole('heading', { name: 'Your library is empty' });
      await title.waitFor();
      const box = page.locator('div.border-dashed').filter({ has: title });
      // A student adds nothing here, so there is no button and the words say where material comes from.
      if (isOld) await removeAll(box.getByRole('button'));
      await sayIn(title.locator('xpath=following-sibling::div[1]'), 'What your courses publish appears here.');
      if (isOld) await removeAll(title.locator('xpath=following-sibling::div[2]'));
      return box;
    },
  },
];

for (const piece of [...pieces, ...classroom]) {
  test(piece.name, async ({ browser }) => {
    const [before, after] = await Promise.all([photograph(browser, piece, true), photograph(browser, piece, false)]);
    const comparison = new Comparison(before, after);
    // Read from the output by whoever wants the figure.
    test.info().annotations.push({ type: 'share', description: `${(comparison.share * 100).toFixed(3)}%` });
    process.stdout.write(
      `share ${test.info().project.name} | ${piece.name} | ${(comparison.share * 100).toFixed(3)}%\n`,
    );
    if (comparison.share > 0) {
      const pictures = { old: before, new: after, difference: comparison.picture };
      for (const [name, body] of Object.entries(pictures)) {
        await test.info().attach(`${name}.png`, { body, contentType: 'image/png' });
        writeFileSync(test.info().outputPath(`${name}.png`), body);
      }
    }
    expect(comparison.share, 'share of the piece that differs').toBeLessThanOrEqual(LIMIT);
  });
}

/** `bypassCSP`, because a piece is put on a whole pixel by a style of the test's own. */
async function photograph(browser: Browser, piece: Piece, isOld: boolean): Promise<Buffer> {
  const context = await browser.newContext({ bypassCSP: true });
  const page = await context.newPage();
  const size = page.viewportSize() ?? { width: 1440, height: 900 };
  // Tall, so that nothing has to scroll and the bars that stay put do not lie over a piece.
  await page.setViewportSize({ width: size.width, height: TALL });
  const camera = new Camera(page);
  await camera.prepare();
  if (isOld) {
    await page.addInitScript((stored) => {
      for (const [key, value] of Object.entries(stored)) {
        localStorage.setItem(`studyhub.v1.${key}`, JSON.stringify(value));
      }
    }, piece.stored ?? {});
  } else {
    await answerCourses(page, piece.data ?? { subject: OS });
  }
  await page.goto(isOld ? `${OLD_APP}${piece.old}` : `${SITE}${piece.site}`, { waitUntil: 'networkidle' });
  const found = await piece.bring(page, isOld);
  await found.waitFor();
  await page.evaluate(async () => document.fonts.ready);
  await page.mouse.move(0, 0);
  // What stands above it differs, and a part of a pixel moves every letter: it is put on a whole one. A window in the
  // middle of the screen is where it is in both, but the two are centred in different ways, and only a whole height
  // makes the browser draw their letters on the same line.
  await found.evaluate((element) => {
    const { x, y, height } = element.getBoundingClientRect();
    if (element.closest('[role="dialog"], [role="alertdialog"], dialog') !== null) {
      element.style.setProperty('height', `${String(Math.ceil(height))}px`);
      return;
    }
    element.style.setProperty('position', 'relative');
    element.style.setProperty('left', `${String(Math.ceil(x) - x)}px`);
    element.style.setProperty('top', `${String(Math.ceil(y) - y)}px`);
  });
  await camera.coverArrows();
  const picture = await found.screenshot({ animations: 'disabled', caret: 'hide' });
  await context.close();
  return picture;
}
