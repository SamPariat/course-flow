import { expect, test } from "@playwright/test";

import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BASE_URL,
  expectImageLoaded,
  expectQrOnWhiteTile,
  gotoSettled,
  type IPageAndBrowserFixture,
  signInThroughUi,
} from "./support";

test("the admin sets the UPI details and the sign-up page shows them with a QR", async ({
  page,
  browser,
}: IPageAndBrowserFixture): Promise<void> => {
  await signInThroughUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/payment");
  await page.getByLabel("UPI ID").fill("not a upi id");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Enter a UPI ID like name@bank.")).toBeVisible();

  await page.getByLabel("UPI ID").fill("garden@okbank");
  await page.getByLabel("Payee name").fill("Semester Garden (test)");
  await page.getByLabel("Amount in rupees").fill("100");
  await page.getByRole("combobox", { name: "How people can join" }).click();
  await page.getByRole("option", { name: "Both" }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Payment settings saved").first()).toBeVisible();
  await expect(page.getByRole("img", { name: /UPI QR code/u })).toBeVisible();
  await expectImageLoaded(page.getByRole("img", { name: /UPI QR code/u }));
  await expectQrOnWhiteTile(page);

  const visitor = await browser.newPage({ baseURL: BASE_URL });
  await gotoSettled(visitor, "/sign-up");
  await expect(visitor.getByRole("img", { name: /UPI QR code/u })).toBeVisible();
  await expectImageLoaded(visitor.getByRole("img", { name: /UPI QR code/u }));
  await expectQrOnWhiteTile(visitor);
  await expect(visitor.getByRole("img", { name: /Semester Garden \(test\), ₹100/u })).toBeVisible();
  await expect(visitor.getByText("garden@okbank")).toBeVisible();
  await expect(visitor.getByRole("tab", { name: "Pay to join" })).toBeVisible();
  await expect(visitor.getByRole("tab", { name: "I have an invite code" })).toBeVisible();
  await visitor.close();
});
