import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const API = 'http://localhost:4301';

export default function nextConfig(phase: string): NextConfig {
  const shared: NextConfig = {
    // Next.js would otherwise write its own text into AGENTS.md, upgrade prompts included. Versions here are pinned.
    agentRules: false,
    experimental: { agentUpgrade: false },
    env: { NEXT_PUBLIC_RELEASE: (process.env['RENDER_GIT_COMMIT'] ?? 'dev').slice(0, 12) },
    images: { unoptimized: true },
    poweredByHeader: false,
    reactStrictMode: true,
    typedRoutes: true,
  };
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    // On Render and in Docker the server in front of the site does this. While developing, Next.js does.
    return {
      ...shared,
      // eslint-disable-next-line @typescript-eslint/require-await -- Next.js asks for a function that returns a promise.
      rewrites: async () => [{ source: '/api/:path*', destination: `${API}/api/:path*` }],
    };
  }
  // Plain files on a CDN: public pages are ready-made HTML, and nothing here ever sleeps.
  return { ...shared, output: 'export' };
}
