'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { adminPages, useAdminAccess } from '../viewmodel/use-admin-access';

/** The pages of Admin, to choose from. */
export function AdminOverview() {
  const t = useTranslations('admin');
  const { can } = useAdminAccess('openAdmin');
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {adminPages
        .filter((page) => page.id !== 'overview' && can?.[page.need] === true)
        .map((page) => (
          <li key={page.id} className="card card-pad">
            <h2 className="section-title">
              <Link href={page.href} className="hover:underline">
                {t(page.id)}
              </Link>
            </h2>
            <p className="mt-1 text-[13px] text-zinc-400">{page.id === 'flags' ? t('flagsBody') : t('peopleBody')}</p>
          </li>
        ))}
    </ul>
  );
}
