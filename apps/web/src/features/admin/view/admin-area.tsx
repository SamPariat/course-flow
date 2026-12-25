'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { NotFoundContent } from '@/features/shell/view/not-found-content';
import { PageHeader } from '@/shared/ui/page-header';
import { SectionTabs } from '@/shared/ui/section-tabs';

import { type AdminNeed, adminPages, useAdminAccess } from '../viewmodel/use-admin-access';

interface AdminAreaProps {
  readonly need: AdminNeed;
  /** The section being shown, where the address does not say it. */
  readonly section?: (typeof adminPages)[number]['href'];
  readonly children: ReactNode;
}

/** Somebody who may not be here is told there is no such page, and nothing of it is asked for. */
export function AdminArea({ need, section, children }: Readonly<AdminAreaProps>) {
  const t = useTranslations('admin');
  const { isAllowed, path, can } = useAdminAccess(need);
  if (!isAllowed) return <NotFoundContent />;
  const pages = adminPages.filter((page) => can?.[page.need] === true);
  const at = section ?? pages.find((page) => path === page.href || path.startsWith(`${page.href}/`))?.href ?? path;
  return (
    <>
      <PageHeader title={t('title')} description={can?.managePeople === true ? t('intro') : t('introEditor')} />
      <SectionTabs
        label={t('sections')}
        current={at}
        tabs={pages.map((page) => ({ href: page.href, label: t(page.id) }))}
      />
      {children}
    </>
  );
}
