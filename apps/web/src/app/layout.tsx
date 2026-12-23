import '@fontsource-variable/figtree';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/500-italic.css';
import '@fontsource/young-serif/latin-400.css';
import './index.css';
import './motion.css';
import './depth.css';

import type { Metadata, Viewport } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { siteConfig } from '@/shared/config/site-config';
import { AppProviders } from '@/shared/providers/app-providers';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('site');
  return {
    metadataBase: siteConfig.origin,
    title: { default: siteConfig.name, template: `%s · ${siteConfig.name}` },
    description: t('description'),
    applicationName: siteConfig.name,
    manifest: '/manifest.webmanifest',
    icons: { icon: '/favicon.png', apple: '/apple-touch-icon.png' },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#090707',
  colorScheme: 'dark',
};

export default async function RootLayout({ children }: { readonly children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className="dark">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
