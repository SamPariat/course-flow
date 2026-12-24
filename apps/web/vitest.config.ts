import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('src', import.meta.url)) } },
  test: {
    environment: 'happy-dom',
    include: ['{codegen,messages,src}/**/*.test.{ts,tsx}'],
    setupFiles: ['vitest.setup.ts'],
    // Only a test that fails takes this long. A busy computer is not a failure.
    testTimeout: 20_000,
    restoreMocks: true,
    unstubGlobals: true,
    coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}'], exclude: ['src/**/*.test.{ts,tsx}'] },
  },
});
