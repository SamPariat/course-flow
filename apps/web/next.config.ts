import { readdirSync } from 'node:fs';

import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import createNextIntlPlugin from 'next-intl/plugin';

const API = 'http://localhost:4301';

const ENGLISH = './messages/en';

const withMessages = createNextIntlPlugin({
  requestConfig: './src/shared/i18n/request.ts',
  experimental: {
    // Writes a type for each file, so a value a text needs cannot be forgotten.
    createMessagesDeclaration: readdirSync(ENGLISH)
      .filter((file) => file.endsWith('.json'))
      .map((file) => `${ENGLISH}/${file}`),
  },
});

export default function nextConfig(phase: string): NextConfig {
  const shared: NextConfig = {
    // Next.js would otherwise write its own text into AGENTS.md, upgrade prompts included. Versions here are pinned.
    agentRules: false,
    experimental: { agentUpgrade: false },
    env: { NEXT_PUBLIC_RELEASE: (process.env['VERCEL_GIT_COMMIT_SHA'] ?? 'dev').slice(0, 12) },
    images: { unoptimized: true },
    poweredByHeader: false,
    reactStrictMode: true,
    typedRoutes: true,
  };
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    // On Vercel and in Docker the server in front of the site does this. While developing, Next.js does.
    return withMessages({
      ...shared,
      // eslint-disable-next-line @typescript-eslint/require-await -- Next.js asks for a function that returns a promise.
      rewrites: async () => [{ source: '/api/:path*', destination: `${API}/api/:path*` }],
    });
  }
  // Plain files on a CDN: public pages are ready-made HTML, and nothing here ever sleeps.
  return withMessages({ ...shared, output: 'export' });
}
