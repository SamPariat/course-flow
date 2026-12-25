// cspell:words Wolfeschlegelsteinhausenbergerdorffvoral Venkataraman aishwarya Aishwarya
import type { Locator, Page } from '@playwright/test';

/** An address of the length a university hands out. */
export const ADDRESS = 'aishwarya.venkataraman@students.university.ac.in';
/** Forty characters, the longest name the API takes, with nowhere to break. */
export const LONG_NAME = 'Wolfeschlegelsteinhausenbergerdorffvoral';

const course = { id: 'course-1', name: 'Operating Systems', colour: '#b34444', visibility: 'EVERYONE' };

export function viewer(over: object): object {
  return {
    viewer: {
      id: 'viewer-1',
      displayName: 'Ana Rao',
      email: 'ana.rao@example.com',
      role: 'OWNER',
      timeZone: 'Europe/Paris',
      dayEndsHour: 4,
      features: ['OPEN_CLASS_LINKS'],
      can: { openAdmin: true, managePeople: true, manageFlags: true, manageCourses: true, createCourses: true },
      ...over,
    },
  };
}

export function person(displayName: string, email: string): object {
  return {
    id: 'person-2',
    displayName,
    email,
    role: 'STUDENT',
    status: 'ACTIVE',
    emailConfirmed: true,
    joinedAt: '2026-10-01T09:00:00Z',
    lastSeenAt: '2026-12-20T09:00:00Z',
    courses: [course],
  };
}

export function invite(email: string): object {
  return {
    id: 'invite-1',
    kind: 'PERSONAL',
    state: 'OPEN',
    email,
    displayName: null,
    label: null,
    courses: [],
    uses: 0,
    maxUses: 1,
    createdAt: '2026-12-20T09:00:00Z',
    expiresAt: '2027-01-03T09:00:00Z',
  };
}

/** Answers these operations instead of `FakeApi`, which must be started first. */
export async function answer(page: Page, data: Readonly<Record<string, object | 'error'>>): Promise<void> {
  await page.route('**/api/graphql', async (route) => {
    const body: unknown = route.request().postDataJSON();
    const name = typeof body === 'object' && body !== null && 'operationName' in body ? body.operationName : '';
    const found = typeof name === 'string' ? data[name] : undefined;
    if (found === undefined) return route.fallback();
    if (found === 'error') {
      return route.fulfill({ json: { errors: [{ message: 'made up', extensions: { code: 'INTERNAL' } }] } });
    }
    return route.fulfill({ json: { data: found } });
  });
}

/** How many pixels the page is wider than the window. */
export async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** How many pixels an element's content is wider than the element, whether it scrolls or hides it. */
export async function spill(element: Locator): Promise<number> {
  return element.evaluate((found) => found.scrollWidth - found.clientWidth);
}
