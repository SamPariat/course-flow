import {
  type Browser,
  type BrowserContext,
  expect,
  type Page,
  test as base,
} from "@playwright/test";

import { BASE_URL } from "./support";

/** Opens another browser page (another person) whose CSP violations also fail the test. */
type TOpenPage = () => Promise<Page>;

/** Hands a fixture value to the test (Playwright calls this parameter `use`). */
type TProvide<T> = (value: T) => Promise<void>;

interface ITestFixtures {
  /** Every `securitypolicyviolation` the pages of this test raised; the test fails if any. */
  readonly cspViolations: string[];
  /** Opens one more page, in its own context, with the same watch. */
  readonly openPage: TOpenPage;
}

/** The one built-in fixture the violation list is named after. */
interface IBrowserNameFixture {
  readonly browserName: string;
}

/** What the fixtures below need from Playwright's own. */
interface IBuiltIns {
  readonly browser: Browser;
  readonly context: BrowserContext;
  readonly cspViolations: string[];
}

/**
 * Makes a context report every Content-Security-Policy violation to the test.
 *
 * @param context - The browser context to watch.
 * @param sink - Where the descriptions are collected.
 */
async function watchCsp(context: BrowserContext, sink: string[]): Promise<void> {
  await context.exposeBinding(
    "reportCspViolation",
    (_source: unknown, description: string): void => {
      sink.push(description);
    },
  );
  await context.addInitScript((): void => {
    document.addEventListener(
      "securitypolicyviolation",
      (event: SecurityPolicyViolationEvent): void => {
        const report: unknown = Reflect.get(window, "reportCspViolation");
        if (typeof report === "function") {
          const where = `${event.sourceFile}:${String(event.lineNumber)}`;
          const what = `${event.violatedDirective} blocked ${event.blockedURI} (${where})`;
          Reflect.apply(report, window, [what]);
        }
      },
    );
  });
}

/**
 * `test` with a watch on the Content-Security-Policy: the production app sets one on its pages
 * (the dev server sets none, so nothing is reported there), and any violation fails the test.
 */
export const test = base.extend<ITestFixtures>({
  cspViolations: [
    // Playwright insists on a destructured first parameter; the browser name is only for the message.
    async ({ browserName }: IBrowserNameFixture, provide: TProvide<string[]>): Promise<void> => {
      const violations: string[] = [];
      await provide(violations);
      expect(violations, `Content-Security-Policy violations in ${browserName}`).toEqual([]);
    },
    { auto: true },
  ],
  context: async (
    { context, cspViolations }: IBuiltIns,
    provide: TProvide<BrowserContext>,
  ): Promise<void> => {
    await watchCsp(context, cspViolations);
    await provide(context);
  },
  openPage: async (
    { browser, cspViolations }: IBuiltIns,
    provide: TProvide<TOpenPage>,
  ): Promise<void> => {
    const contexts: BrowserContext[] = [];
    await provide(async (): Promise<Page> => {
      const context = await browser.newContext({ baseURL: BASE_URL });
      contexts.push(context);
      await watchCsp(context, cspViolations);
      return context.newPage();
    });
    await Promise.all(contexts.map((context: BrowserContext): Promise<void> => context.close()));
  },
});
