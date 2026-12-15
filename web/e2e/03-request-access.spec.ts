import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BASE_URL,
  expectVisibleOrExplain,
  gotoSettled,
  type IPageAndBrowserFixture,
  signInThroughUi,
  STUDENT_PASSWORD,
  TINY_PNG,
  uniqueEmail,
} from "./support";

test("pay, request access, an admin approves, the person signs in", async ({
  page,
  browser,
}: IPageAndBrowserFixture): Promise<void> => {
  const email = uniqueEmail("requester");

  // The person asks to join.
  await gotoSettled(page, "/sign-up");
  await page.getByLabel("Your name").fill("Nia Requester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(STUDENT_PASSWORD);
  await page.getByLabel("UPI transaction reference (UTR)").fill("UTR123456789");
  await page.getByLabel("Payment screenshot").setInputFiles({
    name: "proof.png",
    mimeType: "image/png",
    buffer: TINY_PNG,
  });
  await page.getByLabel("Message").fill("Paid just now.");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(
    page.getByRole("heading", { name: "Request sent" }).or(page.getByRole("alert")).first(),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Request sent" })).toBeVisible();

  // Until approval they cannot sign in, and are told why.
  await gotoSettled(page, "/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(STUDENT_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("still waiting for an admin");

  // The admin sees the request with its screenshot and approves it.
  const adminPage = await browser.newPage({ baseURL: BASE_URL });
  await signInThroughUi(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD);
  await adminPage.goto("/admin/access-requests");
  // If the row is missing, the failure shows what the page did list.
  const row = adminPage.getByRole("row").filter({ hasText: email });
  await expectVisibleOrExplain(adminPage, row);
  await expect(row).toContainText("UTR123456789");
  await row.getByRole("button", { name: "View screenshot" }).click();
  const proof = adminPage.getByRole("dialog").getByRole("img");
  await expect(proof).toBeVisible();
  await expect
    .poll(async (): Promise<number> =>
      proof.evaluate((img: HTMLImageElement): number => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await adminPage.getByRole("button", { name: "Close" }).click();
  await row.getByRole("button", { name: "Approve" }).click();
  await adminPage.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(adminPage.getByRole("row").filter({ hasText: email })).toHaveCount(0);
  await adminPage.close();

  // Now the person can sign in.
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
});
