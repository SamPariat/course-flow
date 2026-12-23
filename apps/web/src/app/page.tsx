import type { Metadata } from 'next';

import { ServiceStatusLine } from '@/features/service-status/view/service-status-line';
import { siteConfig } from '@/shared/config/site-config';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

/** Stands in for the welcome page until milestone 1 brings the real one over. */
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="font-display text-4xl text-zinc-100">{siteConfig.name}</h1>
      <p className="text-zinc-300">{siteConfig.description}</p>
      <ServiceStatusLine />
    </main>
  );
}
