import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  createStudentViaApi,
  type IPageAndBrowserFixture,
  type IPageFixture,
  signInThroughUi,
} from "./support";

test("a deactivated person is signed out at once and cannot sign in", async ({
  page,
  browser,
}: IPageAndBrowserFixture): Promise<void> => {
  const student = await createStudentViaApi("leaver");
  const studentPage = await browser.newPage({
    baseURL: new URL(page.url() || "http://localhost:5180").origin,
  });
  await signInThroughUi(studentPage, student.email, student.password);

  await signInThroughUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/users");
  const row = page.getByRole("row").filter({ hasText: student.email });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Deactivate" }).click();
  await page.getByLabel("Reason").fill("Left the course");
  await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByRole("row").filter({ hasText: student.email })).toContainText(
    "Deactivated",
  );

  // Their open session stops working.
  await studentPage.reload();
  await expect(studentPage).toHaveURL(/\/sign-in/u);

  // And so does signing in again.
  await studentPage.getByLabel("Email").fill(student.email);
  await studentPage.getByLabel("Password").fill(student.password);
  await studentPage.getByRole("button", { name: "Sign in" }).click();
  await expect(studentPage.getByRole("alert")).toContainText("has been deactivated");
  await studentPage.close();

  // An admin can turn them back on.
  await page
    .getByRole("row")
    .filter({ hasText: student.email })
    .getByRole("button", { name: "Activate" })
    .click();
  await expect(page.getByRole("row").filter({ hasText: student.email })).toContainText("Active");
});

test("the last admin cannot deactivate themselves", async ({
  page,
}: IPageFixture): Promise<void> => {
  await signInThroughUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/users");
  const row = page.getByRole("row").filter({ hasText: ADMIN_EMAIL });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
});
