import { expect } from "@playwright/test";

import { test } from "./fixtures";
import { gotoSettled, type IPageFixture } from "./support";

interface ICspFixture extends IPageFixture {
  readonly cspViolations: string[];
}

test("the page policy refuses an inline script, and the watch notices it", async ({
  page,
  cspViolations,
}: ICspFixture): Promise<void> => {
  const response = await page.goto("/sign-in");
  const policy = response?.headers()["content-security-policy"];
  // The dev server sets no policy; the production app does, and this checks it really bites.
  test.skip(policy === undefined, "no Content-Security-Policy on this server (dev server)");
  // Scripts only from this origin: no inline script, no eval.
  expect(policy).toContain("script-src 'self';");
  expect(policy).not.toContain("unsafe-eval");
  await gotoSettled(page, "/sign-in");
  await page.evaluate((): void => {
    const script = document.createElement("script");
    script.textContent = "document.title = 'injected'";
    document.head.append(script);
  });
  await expect(page).not.toHaveTitle("injected");
  await expect.poll((): number => cspViolations.length).toBe(1);
  // The violation was the point of this test, so it must not fail it.
  cspViolations.length = 0;
});
