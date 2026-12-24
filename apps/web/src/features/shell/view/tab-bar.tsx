'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Glide } from '@/shared/ui/glide';
import { Solid } from '@/shared/ui/solid-icons';

import { useNavigation } from '../viewmodel/use-navigation';

import { sectionIcons } from './section-icons';

/** Phones: the most used sections as a bar at the bottom, with More leading to Progress and Settings. */
export function TabBar() {
  const t = useTranslations('shell');
  const { tabs, isTabOn } = useNavigation();
  return (
    <nav
      aria-label={t('sections')}
      // At 320 pixels the six names need its whole width. Spaced wider, as some people read, they take a second row.
      className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap border-t border-zinc-800 bg-second px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] max-[330px]:px-0 sm:hidden"
    >
      <Glide className="rounded-full bg-selected ring-1 ring-selected-line ring-inset" />
      {tabs.map((tab) => {
        const isCurrent = isTabOn(tab);
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={isCurrent ? 'page' : undefined}
            className="flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-[12px]"
          >
            <span
              data-on={isCurrent ? '' : undefined}
              className={`relative flex h-7 w-12 items-center justify-center rounded-full ${isCurrent ? 'text-zinc-100' : 'text-zinc-500'}`}
            >
              <Solid name={sectionIcons[tab.icon]} size={19} />
            </span>
            <span className={isCurrent ? 'text-zinc-100' : 'text-zinc-500'}>{t(`tabs.${tab.id}`)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
