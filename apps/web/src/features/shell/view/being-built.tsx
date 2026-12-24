import { useTranslations } from 'next-intl';

import { EmptyState } from '@/shared/ui/empty-state';

/** What every page that a later milestone brings shows until then. */
export function BeingBuilt() {
  const t = useTranslations('shell');
  return (
    <div className="py-10">
      <h1 className="sr-only">{t('beingBuilt.title')}</h1>
      <EmptyState title={t('beingBuilt.title')}>{t('beingBuilt.body')}</EmptyState>
    </div>
  );
}
