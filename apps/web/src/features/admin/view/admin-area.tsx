'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { NotFoundContent } from '@/features/shell/view/not-found-content';
import { PageHeader } from '@/shared/ui/page-header';
import { SectionTabs } from '@/shared/ui/section-tabs';

import { type AdminNeed, adminPages, useAdminAccess } from '../viewmodel/use-admin-access';

interface AdminAreaProps {
  readonly need: AdminNeed;
  readonly children: ReactNode;
}

/** Somebody who may not be here is told there is no such page, and nothing of it is asked for. */
export function AdminArea({ need, children }: Readonly<AdminAreaProps>) {
  const t = useTranslations('admin');
  const { isAllowed, path, can } = useAdminAccess(need);
  if (!isAllowed) return <NotFoundContent />;
  return (
    <>
      <PageHeader title={t('title')} description={t('intro')} />
      <SectionTabs
        label={t('sections')}
        current={path}
        tabs={adminPages
          .filter((page) => can?.[page.need] === true)
          .map((page) => ({ href: page.href, label: t(page.id) }))}
      />
      {children}
    </>
  );
}
