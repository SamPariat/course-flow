import { expect } from "@playwright/test";

import { test } from "./fixtures";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  gotoSettled,
  type IPageFixture,
  signInThroughUi,
} from "./support";

test("a wrong password is refused in words, then the right one signs in", async ({
  page,
}: IPageFixture): Promise<void> => {
  await gotoSettled(page, "/sign-in");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("The email or password is not correct.");
  await expect(page).toHaveURL(/\/sign-in/u);

  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/u);
});

test("a signed-out visitor is sent to sign-in and returns to the page they wanted", async ({
  page,
}: IPageFixture): Promise<void> => {
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fadmin%2Fusers$/u);
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/users$/u);
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
});

test("the session cookie is not readable from scripts and nothing is stored in the browser", async ({
  page,
}: IPageFixture): Promise<void> => {
  await signInThroughUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  const visible = await page.evaluate((): string => document.cookie);
  expect(visible).toBe("");
  const stored = await page.evaluate((): number => localStorage.length + sessionStorage.length);
  expect(stored).toBe(0);
});
