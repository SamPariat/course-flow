import { expect, test } from "@playwright/test";

import {
  BASE_URL,
  createStudentViaApi,
  gotoSettled,
  type IPageAndBrowserFixture,
  type IPageFixture,
  signInThroughUi,
} from "./support";

test("changing the password keeps this device signed in and replaces the old password", async ({
  page,
}: IPageFixture): Promise<void> => {
  const student = await createStudentViaApi("pw");
  await signInThroughUi(page, student.email, student.password);
  await gotoSettled(page, "/settings");

  await page.getByLabel("Current password").fill("wrong current password");
  await page.getByLabel("New password").fill("a brand new password 1");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("alert")).toContainText("current password is not correct");

  await page.getByLabel("Current password").fill(student.password);
  await page.getByLabel("New password").fill("a brand new password 1");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed").first()).toBeVisible();

  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in/u);

  await page.getByLabel("Email").fill(student.email);
  await page.getByLabel("Password").fill(student.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("email or password is not correct");

  await page.getByLabel("Password").fill("a brand new password 1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
});

test("sign out everywhere ends other sessions too", async ({
  page,
  browser,
}: IPageAndBrowserFixture): Promise<void> => {
  const student = await createStudentViaApi("everywhere");
  await signInThroughUi(page, student.email, student.password);
  const other = await browser.newPage({ baseURL: BASE_URL });
  await signInThroughUi(other, student.email, student.password);

  await gotoSettled(page, "/settings");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL(/\/sign-in/u);

  await other.reload();
  await expect(other).toHaveURL(/\/sign-in/u);
  await other.close();
});
