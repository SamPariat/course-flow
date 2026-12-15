import { type APIResponse, expect, type Locator, type Page, request } from "@playwright/test";

/** Where the app is served. */
export const BASE_URL: string = process.env["E2E_BASE_URL"] ?? "http://localhost:5180";

/** The admin created for this run, by the `web-e2e` make target. */
export const ADMIN_EMAIL: string = process.env["E2E_ADMIN_EMAIL"] ?? "admin@example.com";

/** Password of that admin; random per run and never stored. */
export const ADMIN_PASSWORD: string = process.env["E2E_ADMIN_PASSWORD"] ?? "";

/** A password that passes the rules, for the accounts the tests create. */
export const STUDENT_PASSWORD = "e2e-student-pw-1";

/** The smallest valid PNG (1x1), used as a payment screenshot. */
export const TINY_PNG: Buffer = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** One screen size to check. */
export interface IViewport {
  /** Width in CSS pixels. */
  readonly width: number;
  /** Height in CSS pixels. */
  readonly height: number;
}

/** The three widths the brief names. */
export const VIEWPORTS: readonly IViewport[] = [
  { width: 360, height: 780 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

/**
 * Makes an email address nobody has used in this database.
 *
 * @param prefix - A word that says what the account is for.
 * @returns For example `nia-k3x9a2@example.com`.
 */
export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/**
 * Signs in through the sign-in page, the way a person would.
 *
 * @param page - The browser page.
 * @param email - Account email.
 * @param password - Account password.
 */
export async function signInThroughUi(page: Page, email: string, password: string): Promise<void> {
  await gotoSettled(page, "/sign-in");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await expectVisibleOrExplain(page, page.getByRole("navigation").first());
}

/** What a student made through the API looks like. */
export interface IStudent {
  /** Email. */
  readonly email: string;
  /** Password. */
  readonly password: string;
}

/**
 * Fails with the status and body when an API call did not succeed.
 *
 * @param response - The response to check.
 */
async function expectOk(response: APIResponse): Promise<void> {
  expect(response.ok(), `${String(response.status())} ${await response.text()}`).toBe(true);
}

/**
 * Creates a student quickly through the API (admin invite, then sign-up), so a test about
 * something else does not have to click through sign-up first.
 *
 * @param prefix - A word for the email.
 * @returns The new account.
 */
export async function createStudentViaApi(prefix: string): Promise<IStudent> {
  const headers = { Origin: BASE_URL };
  const admin = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: headers });
  const signIn = await admin.post("/api/v1/auth/sign-in", {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  await expectOk(signIn);
  const invite = await admin.post("/api/v1/admin/invites", {
    data: { role: "student", expires_in_days: 7 },
  });
  await expectOk(invite);
  const body: unknown = await invite.json();
  const code = typeof body === "object" && body !== null && "code" in body ? body.code : null;
  expect(typeof code).toBe("string");
  await admin.dispose();

  const email = uniqueEmail(prefix);
  const anonymous = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: headers });
  const signUp = await anonymous.post("/api/v1/auth/sign-up", {
    data: { invite_code: code, email, display_name: "E2E Student", password: STUDENT_PASSWORD },
  });
  await expectOk(signUp);
  await anonymous.dispose();
  return { email, password: STUDENT_PASSWORD };
}

/**
 * Reads how far the page scrolls sideways.
 *
 * @param page - The browser page.
 * @returns Pixels of horizontal overflow (0 when there is none).
 */
export async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(
    (): number => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** What a test that only needs a page receives. */
export interface IPageFixture {
  /** A fresh browser page. */
  readonly page: Page;
}

/** What a test that also opens other people's pages receives. */
export interface IPageAndOpenFixture {
  /** A fresh browser page. */
  readonly page: Page;
  /** Opens one more page, in its own browser context, for another person. */
  readonly openPage: () => Promise<Page>;
}

/**
 * Names the elements that stick out past the right edge of the window, to explain an overflow.
 *
 * @param page - The browser page.
 * @returns Up to five short descriptions, widest overshoot first.
 */
export async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate((): string[] => {
    const limit = document.documentElement.clientWidth;
    return Array.from(document.body.querySelectorAll("*"))
      .map((element: Element): [number, string] => [
        element.getBoundingClientRect().right - limit,
        `${element.tagName.toLowerCase()}.${(element.getAttribute("class") ?? "").slice(0, 60)}`,
      ])
      .filter(([over]: [number, string]): boolean => over > 0)
      .sort((a: [number, string], b: [number, string]): number => b[0] - a[0])
      .slice(0, 5)
      .map(([over, name]: [number, string]): string => `${name} (+${String(Math.round(over))}px)`);
  });
}

/**
 * Checks that an `<img>` really decoded (a broken image is still "visible" but has no width).
 *
 * @param image - Locator for one image.
 */
export async function expectImageLoaded(image: Locator): Promise<void> {
  await expect
    .poll(async (): Promise<number> =>
      image.evaluate((element: Element): number =>
        element instanceof HTMLImageElement ? element.naturalWidth : 0,
      ),
    )
    .toBeGreaterThan(0);
}

/**
 * Waits for something to be visible and, when it is not, fails with what the page shows instead,
 * so a rare failure explains itself.
 *
 * @param page - The browser page.
 * @param target - What should become visible.
 */
export async function expectVisibleOrExplain(page: Page, target: Locator): Promise<void> {
  try {
    await expect(target).toBeVisible();
  } catch (error: unknown) {
    const shown = await page.locator("body").innerText();
    throw new Error(`${page.url()} shows: ${shown.replace(/\s+/gu, " ").slice(0, 600)}`, {
      cause: error,
    });
  }
}

/**
 * Opens a page and waits until its scripts have settled. Typing into a form before React has
 * attached its handlers would be lost, which made the tests fail now and then.
 *
 * @param page - The browser page.
 * @param path - Where to go.
 */
export async function gotoSettled(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/**
 * Checks that a payment QR sits on a white tile (dark modules on a light ground, which phone
 * cameras need) that is square and large enough to leave a quiet zone around the picture.
 *
 * @param page - The browser page.
 */
export async function expectQrOnWhiteTile(page: Page): Promise<void> {
  const tile = page.getByTestId("qr-tile").first();
  await expect(tile).toBeVisible();
  await expect(tile).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const box = await tile.boundingBox();
  const image = await tile.getByRole("img").boundingBox();
  expect(box).not.toBeNull();
  expect(image).not.toBeNull();
  if (box !== null && image !== null) {
    expect(Math.round(box.width)).toBe(Math.round(box.height));
    // At least 16 px (4 modules at the drawn size) between the tile edge and the picture.
    expect(image.x - box.x).toBeGreaterThanOrEqual(16);
    expect(box.x + box.width - (image.x + image.width)).toBeGreaterThanOrEqual(16);
    expect(image.y - box.y).toBeGreaterThanOrEqual(16);
  }
}
