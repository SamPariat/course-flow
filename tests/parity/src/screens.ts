import type { Page } from '@playwright/test';

/** Asks to sign out, from the menu of the person signed in: a window both apps have. */
async function askToSignOut(page: Page): Promise<void> {
  await page
    .locator('button:visible', { hasText: /menu|ana/i })
    .or(page.getByRole('button', { name: 'Menu' }))
    .first()
    .click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  // The new site keeps nothing in the browser, so it says something else here on purpose. Both are given the same words,
  // and the window around them is what is compared.
  await page.getByText(/^(Your data is saved to your account first|This browser signs out\.)/).evaluate((element) => {
    element.replaceChildren('The same words in both apps.');
  });
  await page.mouse.move(0, 0);
}

/** Opens the menu of the person signed in. */
async function openProfileMenu(page: Page): Promise<void> {
  await page
    .locator('button:visible', { hasText: /menu|ana/i })
    .or(page.getByRole('button', { name: 'Menu' }))
    .first()
    .click();
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
  await page.mouse.move(0, 0);
}

async function openShortcuts(page: Page): Promise<void> {
  await page.getByText('This page does not exist').first().waitFor();
  await page.keyboard.press('?');
  await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
}

/**
 * The new site has other ways in than an e-mailed code, and a button that shows the password. Both are left out of the
 * picture: the link gets the same words in both apps.
 */
async function evenOutSignIn(page: Page): Promise<void> {
  await page.getByLabel('Password', { exact: true }).waitFor();
  await page.getByRole('button', { name: /^Forgot your password\?/u }).evaluate((element) => {
    element.replaceChildren('The same words in both apps.');
  });
  await page.getByRole('button', { name: 'Show password' }).evaluateAll((elements) => {
    for (const element of elements) element.remove();
  });
}

/** One screen of the old app and the address it has in the new one. */
export interface Screen {
  readonly name: string;
  /** The part after `#` in the old app. */
  readonly legacy: string;
  readonly site: string;
  /** The milestone that brings it over. */
  readonly milestone: number;
  /** Set to true in the change that brings it over. From then on it must match. */
  readonly ported: boolean;
  /** Compared with the old app built with accounts, which words this screen as the new site does. */
  readonly hasAccounts?: true;
  /** Photographed by somebody signed in. */
  readonly isSignedIn?: true;
  /** What is done on the page before it is photographed. */
  arrange?(page: Page): Promise<void>;
}

const later = { ported: false } as const;

export const screens: readonly Screen[] = [
  { name: 'Welcome', legacy: '/welcome', site: '/', milestone: 1, ported: true, hasAccounts: true },
  {
    name: 'Sign in',
    legacy: '/subjects',
    site: '/sign-in',
    milestone: 1,
    ported: true,
    hasAccounts: true,
    arrange: evenOutSignIn,
  },
  {
    name: 'Not found',
    legacy: '/nowhere',
    site: '/nowhere',
    milestone: 1,
    ported: true,
    hasAccounts: true,
    isSignedIn: true,
  },
  {
    name: 'Sign out question',
    legacy: '/nowhere',
    site: '/nowhere',
    milestone: 1,
    ported: true,
    hasAccounts: true,
    isSignedIn: true,
    arrange: askToSignOut,
  },
  {
    name: 'Profile menu',
    legacy: '/nowhere',
    site: '/nowhere',
    milestone: 1,
    ported: true,
    hasAccounts: true,
    isSignedIn: true,
    arrange: openProfileMenu,
  },
  {
    name: 'Keyboard shortcuts',
    legacy: '/nowhere',
    site: '/nowhere',
    milestone: 1,
    ported: true,
    hasAccounts: true,
    isSignedIn: true,
    arrange: openShortcuts,
  },
  { name: 'Subjects', legacy: '/subjects', site: '/subjects', milestone: 2, ...later },
  { name: 'Subject', legacy: '/subjects/os', site: '/subjects/view?id=os', milestone: 2, ...later },
  { name: 'Syllabus import', legacy: '/subjects/daa/import', site: '/subjects/import?id=daa', milestone: 2, ...later },
  { name: 'All topics', legacy: '/topics', site: '/topics', milestone: 2, ...later },
  { name: 'Topic', legacy: '/topics/os-pdf-u3-t2', site: '/topics/view?id=os-pdf-u3-t2', milestone: 2, ...later },
  {
    name: 'Topic edit',
    legacy: '/topics/os-pdf-u3-t2/edit',
    site: '/topics/edit?id=os-pdf-u3-t2',
    milestone: 2,
    ...later,
  },
  { name: 'Course planner', legacy: '/course-planner', site: '/course-planner', milestone: 3, ...later },
  {
    name: 'Course planner, timeline',
    legacy: '/course-planner?tab=eng-timeline',
    site: '/course-planner?tab=eng-timeline',
    milestone: 3,
    ...later,
  },
  {
    name: 'Course planner, overlap',
    legacy: '/course-planner?tab=overlap',
    site: '/course-planner?tab=overlap',
    milestone: 3,
    ...later,
  },
  {
    name: 'Course planner, sections',
    legacy: '/course-planner?tab=sections',
    site: '/course-planner?tab=sections',
    milestone: 3,
    ...later,
  },
  {
    name: 'Course planner, courses',
    legacy: '/course-planner?tab=engineering',
    site: '/course-planner?tab=engineering',
    milestone: 3,
    ...later,
  },
  { name: 'Classroom', legacy: '/classroom', site: '/classroom', milestone: 4, ...later },
  {
    name: 'Lecture',
    legacy: '/classroom?r=plan%3Aos_full&v=L3',
    site: '/classroom?r=plan%3Aos_full&v=L3',
    milestone: 4,
    ...later,
  },
  { name: 'Notes', legacy: '/classroom?view=notes', site: '/classroom?view=notes', milestone: 4, ...later },
  { name: 'Library', legacy: '/classroom?view=library', site: '/classroom?view=library', milestone: 4, ...later },
  { name: 'Bookmarks', legacy: '/classroom?view=bookmarks', site: '/classroom?view=bookmarks', milestone: 4, ...later },
  { name: 'Question bank', legacy: '/questions', site: '/questions', milestone: 5, ...later },
  { name: 'Practice', legacy: '/practice', site: '/practice', milestone: 5, ...later },
  { name: 'Mock test', legacy: '/mock', site: '/mock', milestone: 5, ...later },
  { name: 'Exam rescue', legacy: '/rescue', site: '/rescue', milestone: 5, ...later },
  { name: 'Dashboard', legacy: '/', site: '/dashboard', milestone: 6, ...later },
  { name: 'Progress', legacy: '/analytics', site: '/analytics', milestone: 6, ...later },
  { name: 'Settings', legacy: '/settings', site: '/settings', milestone: 6, ...later },
  { name: 'Search', legacy: '/search', site: '/search', milestone: 6, ...later },
  { name: 'Group', legacy: '/group', site: '/group', milestone: 7, ...later },
];
