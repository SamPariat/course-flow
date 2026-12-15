import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

import { test } from "./fixtures";
import type { IPageFixture, IViewport } from "./support";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  expectVisibleOrExplain,
  overflowingElements,
  sidewaysOverflow,
  signInThroughUi,
  VIEWPORTS,
} from "./support";

/** One accessibility violation as axe reports it. */
type TViolation = Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number];

/** One page element a violation points at. */
type TNode = TViolation["nodes"][number];

/** A screen to check and what proves it has finished loading. */
interface IScreen {
  readonly path: string;
  readonly ready: (page: Page) => Promise<void>;
}

const PUBLIC_SCREENS: readonly IScreen[] = [
  {
    path: "/sign-in",
    ready: async (page: Page): Promise<void> => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
  },
  {
    path: "/sign-up",
    ready: async (page: Page): Promise<void> => {
      await expect(page.getByRole("tab").first()).toBeVisible();
    },
  },
];

const ADMIN_SCREENS: readonly IScreen[] = [
  "/admin/access-requests",
  "/admin/invites",
  "/admin/users",
  "/admin/payment",
  "/admin/audit",
  "/settings",
].map((path: string): IScreen => ({
  path,
  ready: async (page: Page): Promise<void> => {
    await expectVisibleOrExplain(page, page.getByRole("main").getByRole("heading", { level: 1 }));
    await page.waitForLoadState("networkidle");
  },
}));

/**
 * Checks one screen at one width: no accessibility violations and no sideways scroll.
 *
 * @param page - The browser page, already signed in when the screen needs it.
 * @param screen - The screen.
 * @param viewport - The width to check at.
 */
async function checkScreen(page: Page, screen: IScreen, viewport: IViewport): Promise<void> {
  await page.setViewportSize(viewport);
  await page.goto(screen.path);
  await screen.ready(page);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations.map(
      (violation: TViolation): string =>
        `${violation.id}: ${violation.nodes.map((node: TNode): string => node.target.join(" ")).join(" | ")}`,
    ),
    `${screen.path} at ${String(viewport.width)}px`,
  ).toEqual([]);
  const overflow = await sidewaysOverflow(page);
  expect(
    overflow,
    `${screen.path} at ${String(viewport.width)}px scrolls sideways: ${overflow > 0 ? (await overflowingElements(page)).join("; ") : ""}`,
  ).toBe(0);
}

for (const locale of ["en-IN", "hi-IN"] as const) {
  test.describe(`screens in ${locale}`, (): void => {
    test.use({ locale });
    test.setTimeout(180_000);

    test("public screens are accessible and fit the width", async ({
      page,
    }: IPageFixture): Promise<void> => {
      for (const viewport of VIEWPORTS) {
        for (const screen of PUBLIC_SCREENS) {
          await checkScreen(page, screen, viewport);
        }
      }
    });

    test("admin screens are accessible and fit the width", async ({
      page,
    }: IPageFixture): Promise<void> => {
      await signInThroughUi(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      const hindi = locale === "hi-IN";
      if (hindi) {
        // Saved to the admin's account, so every following page load comes up in Hindi.
        await page.getByRole("radio", { name: "हिन्दी" }).first().click();
        await expect(page.locator("html")).toHaveAttribute("lang", "hi");
      }
      try {
        for (const viewport of VIEWPORTS) {
          for (const screen of ADMIN_SCREENS) {
            await checkScreen(page, screen, viewport);
          }
        }
      } finally {
        if (hindi) {
          await page.setViewportSize(VIEWPORTS[2] ?? { width: 1280, height: 800 });
          await page.goto("/settings");
          await page.getByRole("radio", { name: "English" }).first().click();
          await expect(page.locator("html")).toHaveAttribute("lang", "en");
        }
      }
    });
  });
}
