import { expect } from "@playwright/test";

import { test } from "./fixtures";
import { createStudentViaApi, gotoSettled, type IPageFixture, signInThroughUi } from "./support";

test("the language chosen in the app is saved to the account and comes back after signing in", async ({
  page,
}: IPageFixture): Promise<void> => {
  const student = await createStudentViaApi("lang");
  await signInThroughUi(page, student.email, student.password);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByRole("radio", { name: "हिन्दी" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");

  await gotoSettled(page, "/settings");
  await page.getByRole("button", { name: "साइन आउट", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in/u);

  // A fresh page load knows nothing about the choice (nothing is stored in the browser), so the
  // browser's own language, English, is used until the person signs in.
  await gotoSettled(page, "/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  expect(await page.evaluate((): number => localStorage.length + sessionStorage.length)).toBe(0);

  await signInThroughUi(page, student.email, student.password);
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("navigation", { name: "मुख्य मेनू" })).toBeVisible();
});
