import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'specs',
  outputDir: 'results',
  forbidOnly: process.env['CI'] !== undefined,
  fullyParallel: true,
  retries: 0,
  timeout: 45_000,
  reporter: [['list'], ['html', { outputFolder: 'report', open: 'never' }]],
  use: { ...devices['Desktop Chrome'], contextOptions: { reducedMotion: 'reduce' }, serviceWorkers: 'block' },
  projects: [
    { name: 'setup', testMatch: 'example-plan.setup.ts' },
    ...[
      { name: 'phone', width: 390, height: 844 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'computer', width: 1440, height: 900 },
    ].map(({ name, ...viewport }) => ({
      name,
      testMatch: ['parity.spec.ts', 'pieces.spec.ts', 'courses-pieces.spec.ts'],
      dependencies: ['setup'],
      use: { viewport },
    })),
  ],
});
