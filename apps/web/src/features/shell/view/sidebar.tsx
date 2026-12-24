'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Glide } from '@/shared/ui/glide';
import { Logo, Tagline } from '@/shared/ui/logo';
import { SidebarArcs } from '@/shared/ui/page-beams';
import { Solid } from '@/shared/ui/solid-icons';

import { addresses, useNavigation } from '../viewmodel/use-navigation';

import { type MenuActions, ProfileMenu } from './profile-menu';
import { SaveState } from './save-state';
import { sectionIcons } from './section-icons';

/**
 * For tablets and up: the logo, every section, where your work is kept and the profile menu. Narrow from 640px, with names
 * from 1280px. Phones get the tab bar instead.
 */
export function Sidebar(menu: Readonly<MenuActions>) {
  const t = useTranslations('shell');
  const { sections, isOn } = useNavigation();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[92px] flex-col border-r border-zinc-800 bg-second sm:flex xl:w-[232px]">
      <SidebarArcs />
      <div className="mt-4 mb-4">
        <Link href={addresses.home} className="mx-auto block w-fit rounded-lg p-1" aria-label={t('home')}>
          <Logo className="h-auto w-[64px] xl:w-[150px]" title={null} />
        </Link>
        <Tagline className="mt-1.5 max-xl:hidden" />
      </div>
      <nav
        aria-label={t('sections')}
        className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 xl:px-3"
      >
        <Glide className="rounded-lg bg-selected ring-1 ring-selected-line ring-inset" />
        {sections.map((section) => {
          const isCurrent = isOn(section);
          const name = t(`names.${section.id}`);
          const short = t(`shortNames.${section.id}`);
          return (
            <Link
              key={section.id}
              href={section.href}
              title={t('linkTitle', { name, key: section.key.toUpperCase() })}
              // The name has to contain what is written on the link, which is shorter on narrower screens.
              aria-label={name.includes(short) ? name : t('linkName', { short, name })}
              aria-current={isCurrent ? 'page' : undefined}
              data-on={isCurrent ? '' : undefined}
              className={`relative flex min-h-12 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-[12px] leading-none transition-colors xl:min-h-11 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[14px] ${
                isCurrent ? 'font-medium text-zinc-100' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
              }`}
            >
              <Solid name={sectionIcons[section.id]} size={22} />
              <span className="xl:hidden">{short}</span>
              <span className="hidden xl:inline">{name}</span>
            </Link>
          );
        })}
      </nav>
      <footer className="flex flex-col gap-1 border-t border-zinc-800 p-2 xl:p-3">
        <SaveState look="rail" />
        <div className="xl:hidden">
          <ProfileMenu side="top" look="compact" {...menu} />
        </div>
        <div className="hidden xl:block">
          <ProfileMenu side="top" look="wide" {...menu} />
        </div>
      </footer>
    </aside>
  );
}
