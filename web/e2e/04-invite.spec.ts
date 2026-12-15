import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BASE_URL,
  gotoSettled,
  type IPageAndBrowserFixture,
  signInThroughUi,
  STUDENT_PASSWORD,
  uniqueEmail,
} from "./support";

test("an admin creates an invite and someone signs up with it", async ({
  page,
  browser,
}: IPageAndBrowserFixture): Promise<void> => {
  await signInThroughUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/invites");
  await page.getByRole("button", { name: "Create invite" }).click();
  const code = (await page.getByTestId("invite-code").textContent())?.trim() ?? "";
  expect(code.length).toBeGreaterThan(8);
  await page.getByRole("button", { name: "Close" }).click();

  const visitor = await browser.newPage({ baseURL: BASE_URL });
  const email = uniqueEmail("invited");
  await gotoSettled(visitor, "/sign-up");
  await visitor.getByRole("tab", { name: "I have an invite code" }).click();
  await visitor.getByLabel("Invite code", { exact: true }).fill(code);
  await visitor.getByLabel("Your name").fill("Ira Invited");
  await visitor.getByLabel("Email").fill(email);
  await visitor.getByLabel("Password").fill(STUDENT_PASSWORD);
  await visitor.getByRole("button", { name: "Create account" }).click();
  await expect(visitor.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  // A student has no admin screens.
  await expect(visitor.getByRole("link", { name: "Access requests" })).toHaveCount(0);

  // The code works once.
  const again = await browser.newPage({ baseURL: BASE_URL });
  await gotoSettled(again, "/sign-up");
  await again.getByRole("tab", { name: "I have an invite code" }).click();
  await again.getByLabel("Invite code", { exact: true }).fill(code);
  await again.getByLabel("Your name").fill("Second Person");
  await again.getByLabel("Email").fill(uniqueEmail("second"));
  await again.getByLabel("Password").fill(STUDENT_PASSWORD);
  await again.getByRole("button", { name: "Create account" }).click();
  await expect(again.getByRole("alert")).toBeVisible();
  await visitor.close();
  await again.close();
});
