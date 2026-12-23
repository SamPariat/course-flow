'use client';

import { useTranslations } from 'next-intl';

import { useServiceStatusViewModel } from '../viewmodel/use-service-status-view-model';

export function ServiceStatusLine() {
  const t = useTranslations('service-status');
  const { state } = useServiceStatusViewModel();
  return (
    <p role="status" className="text-sm text-zinc-400">
      {t(state)}
    </p>
  );
}
