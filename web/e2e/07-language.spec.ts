import { expect, test } from "@playwright/test";

import { createStudentViaApi, type IPageFixture, signInThroughUi } from "./support";

test("the language chosen in the app is saved to the account and survives signing out and in", async ({
  page,
}: IPageFixture): Promise<void> => {
  const student = await createStudentViaApi("lang");
  await signInThroughUi(page, student.email, student.password);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByRole("radio", { name: "हिन्दी" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");

  await page.goto("/settings");
  await page.getByRole("button", { name: "साइन आउट", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in/u);
  // Signed out, the browser's own language (English) is used again.
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();

  await page.getByLabel("Email").fill(student.email);
  await page.getByLabel("Password").fill(student.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("navigation", { name: "मुख्य मेनू" })).toBeVisible();
});
