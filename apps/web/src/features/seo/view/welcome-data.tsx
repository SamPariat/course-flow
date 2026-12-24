import { getTranslations } from 'next-intl/server';

import { publicSiteViewModel } from '../viewmodel/public-site-view-model';

import { JsonLd } from './json-ld';

export async function WelcomeData() {
  const t = await getTranslations('site');
  return <JsonLd text={publicSiteViewModel.websiteData(t('description'))} />;
}
