import { defineConfig, devices } from '@playwright/test';

import { SITE, SITE_IN_MADE_UP_LANGUAGE } from './src/addresses.ts';

export default defineConfig({
  testDir: 'specs',
  outputDir: 'results',
  forbidOnly: process.env['CI'] !== undefined,
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: SITE,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'owner', use: devices['Desktop Chrome'], testMatch: 'owner.setup.ts' },
    {
      name: 'chromium',
      dependencies: ['owner'],
      use: devices['Desktop Chrome'],
      testIgnore: ['languages.spec.ts', 'lighthouse.spec.ts'],
    },
    // One page at a time, because another one would slow it down.
    { name: 'lighthouse', testMatch: 'lighthouse.spec.ts', workers: 1 },
    {
      name: 'made-up-language',
      use: { ...devices['Desktop Chrome'], baseURL: SITE_IN_MADE_UP_LANGUAGE },
      testMatch: 'languages.spec.ts',
    },
  ],
});
