import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { publicSiteViewModel } from '../viewmodel/public-site-view-model';

/** Title, description, canonical address and social card of one public page. */
export async function publicPageMetadata(path: string): Promise<Metadata> {
  const [page, t] = await Promise.all([publicSiteViewModel.page(path), getTranslations('seo')]);
  const { title, description } = page;
  const image = { url: '/og.png', width: 1200, height: 630, alt: t('imageAlt') };
  return {
    // The welcome page is the site: its title is the name, not "name · name".
    title: path === '/' ? { absolute: title } : title,
    description,
    alternates: { canonical: path, types: { 'text/markdown': page.markdownPath } },
    openGraph: {
      type: 'website',
      siteName: publicSiteViewModel.name,
      url: path,
      title,
      description,
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}
