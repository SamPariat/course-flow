import { expect, test } from '@playwright/test';

import { FakeApi } from '../src/fake-api.ts';

// The content policy refuses code made from text. Zod tries it unless told not to, and the browser then logs an issue.
for (const [path, button] of [
  ['/', undefined],
  ['/sign-in', 'Forgot your password? Other ways in'],
] as const) {
  test(`${path} asks for nothing that the content policy refuses`, async ({ page }) => {
    const browser = await page.context().newCDPSession(page);
    const refused: string[] = [];
    browser.on('Audits.issueAdded', ({ issue }) => {
      const violation = issue.details.contentSecurityPolicyIssueDetails;
      if (violation !== undefined) refused.push(violation.contentSecurityPolicyViolationType);
    });
    await browser.send('Audits.enable');
    await new FakeApi(page, { who: 'nobody' }).start();
    await page.goto(path);
    const shown =
      button === undefined ? page.getByRole('heading', { level: 1 }) : page.getByRole('button', { name: button });
    await expect(shown.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(refused).toEqual([]);
  });
}
