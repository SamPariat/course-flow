'use client';

import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useAccountMenu } from '../viewmodel/use-account-menu';
import { addresses } from '../viewmodel/use-navigation';
import { useSyncState } from '../viewmodel/use-sync-state';

const icons = {
  synced: <Cloud size={15} />,
  syncing: <RefreshCw size={15} className="animate-spin" />,
  offline: <CloudOff size={15} />,
};

const looks = {
  /** At the foot of the sidebar. */
  rail: {
    link: 'min-h-9 flex-col px-1 py-1 text-center leading-tight xl:flex-row xl:justify-start xl:px-2',
    label: 'max-xl:sr-only',
  },
  /** In the top bar of a phone. */
  bar: { link: 'min-h-11 min-w-11 px-1 whitespace-nowrap', label: 'sr-only' },
};

/** Whether your changes are in your account. */
export function SaveState({ look }: { readonly look: keyof typeof looks }) {
  const t = useTranslations('shell');
  const state = useSyncState();
  const { email } = useAccountMenu();
  const title = {
    synced: t('sync.syncedTitle', { email }),
    syncing: t('sync.syncingTitle'),
    offline: t('sync.offlineTitle'),
  }[state];
  return (
    <Link
      href={addresses.account}
      className={`flex items-center justify-center gap-2 rounded-md text-[12px] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 ${looks[look].link}`}
      title={title}
      aria-label={t('sync.name', { state: t(`sync.${state}`), title })}
    >
      {icons[state]}
      <span className={looks[look].label}>{t(`sync.${state}`)}</span>
    </Link>
  );
}
