import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'specs',
  outputDir: 'results',
  forbidOnly: process.env['CI'] !== undefined,
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4300',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'], testIgnore: 'languages.spec.ts' },
    {
      name: 'made-up-language',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4304' },
      testMatch: 'languages.spec.ts',
    },
  ],
});
