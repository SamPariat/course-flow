import '@fontsource-variable/figtree';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/500-italic.css';
import '@fontsource/young-serif/latin-400.css';
import './index.css';
import './motion.css';
import './depth.css';
import './additions.css';

import type { Metadata, Viewport } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { siteConfig } from '@/shared/config/site-config';
import { Messages } from '@/shared/i18n/messages';
import { AppProviders } from '@/shared/providers/app-providers';
import { motion } from '@/shared/ui/motion';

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
    // The script in the head writes data-motion on this element before React reads it.
    <html lang={locale} className="dark" suppressHydrationWarning>
      <head>
        {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- Our own constant, allowed by its hash in the content policy. */}
        <script dangerouslySetInnerHTML={{ __html: motion.bootScript }} />
      </head>
      <body>
        <AppProviders>
          {/* For error.tsx, which stands where a page's own texts are gone. */}
          <Messages of={['error-page']}>{children}</Messages>
        </AppProviders>
      </body>
    </html>
  );
}
