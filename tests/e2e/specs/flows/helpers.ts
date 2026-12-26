import { type APIResponse, type Browser, expect, type Page, type Route } from '@playwright/test';
import { z } from 'zod';

import { SITE } from '../../src/addresses.ts';
import { OWNER_STATE, PASSWORD } from '../../src/owner.ts';

/** New for every run, so addresses never meet the ones of an earlier run or of another tester. */
// eslint-disable-next-line sonarjs/pseudo-random -- Makes addresses unique; nothing secret comes from it.
export const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const isSoonOver = (response: APIResponse) =>
  response.status() === 429 && Number(response.headers()['retry-after'] ?? 0) < 60;

/**
 * A browser of its own against the real API. The whole computer shares its allowance of requests (60 at once, then 5 a
 * second), with other tests too, so a request refused for that is sent again a little later: it was not carried out. The
 * limits on wrong passwords and codes last much longer, and are left alone.
 */
export async function openContext(browser: Browser, storageState?: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: SITE,
    ...(storageState !== undefined && { storageState }),
  });
  await context.route('**/api/**', async (route) => {
    try {
      let response = await route.fetch();
      for (let tries = 0; isSoonOver(response) && tries < 15; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        response = await route.fetch();
      }
      await route.fulfill({ response });
    } catch (error) {
      // A request still under way when its test ends has nobody left to answer.
      if (!(error instanceof Error && /closed|Test ended/u.test(error.message))) throw error;
    }
  });
  return context.newPage();
}

/** In the session that `owner.setup.ts` made. */
export async function openAsOwner(browser: Browser): Promise<Page> {
  const page = await openContext(browser, OWNER_STATE);
  await page.goto('/admin/people');
  await expect(page.getByRole('heading', { level: 2, name: 'People', exact: true })).toBeVisible();
  return page;
}

/** Makes a personal invite on the owner's People page and gives its link. */
export async function invite(owner: Page, email: string, name: string): Promise<string> {
  await owner.getByLabel('E-mail address').fill(email);
  await owner.getByLabel('Name (optional)').fill(name);
  await owner.getByRole('button', { name: 'Make the invite' }).click();
  const link = await owner.getByRole('textbox', { name: `Link for ${name}` }).inputValue();
  await owner.getByRole('button', { name: 'Done' }).click();
  return link;
}

/** A new person in a new browser, joined with a new invite. */
export async function join(browser: Browser, owner: Page, email: string, name: string): Promise<Page> {
  const link = await invite(owner, email, name);
  const page = await openContext(browser);
  await page.goto(link);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Join' }).click();
  await page.waitForURL('**/dashboard');
  return page;
}

/** Signs in with a password, on the sign-in page. */
export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Goes from the password to the code of another device and the owner code. */
export async function openOtherWays(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Forgot your password? Other ways in' }).click();
}

const named = z.object({ operationName: z.string() });

/** Takes over one GraphQL operation and leaves the rest to whoever answers them. Call it after `FakeApi.start`. */
export async function onOperation(page: Page, name: string, handle: (route: Route) => Promise<void>): Promise<void> {
  await page.route('**/api/graphql', async (route) => {
    const { operationName } = named.parse(route.request().postDataJSON());
    return operationName === name ? handle(route) : route.fallback();
  });
}

/** A promise that the test lets go of when it wants, to hold an answer back. */
export function gate(): { readonly opened: Promise<unknown>; open(): void } {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  return {
    opened: promise,
    open: () => {
      resolve(true);
    },
  };
}
