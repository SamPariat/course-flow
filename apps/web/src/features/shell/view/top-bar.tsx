'use client';

import { Command, Search, Timer } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Button } from '@/shared/ui/button';
import { Logo } from '@/shared/ui/logo';
import { BarBeams } from '@/shared/ui/page-beams';

import { useModKey } from '../viewmodel/use-mod-key';
import { addresses } from '../viewmodel/use-navigation';
import { usePassedTitle } from '../viewmodel/use-page-change';

import { type MenuActions, ProfileMenu } from './profile-menu';
import { SaveState } from './save-state';

interface TopBarProps extends MenuActions {
  onSearch(): void;
  onTimer(): void;
}

/**
 * The row above every page: search, quick actions and the study timer. On phones it also carries the logo, the save state
 * and the profile menu, which wider screens keep in the sidebar.
 */
export function TopBar({ onSearch, onTimer, ...menu }: Readonly<TopBarProps>) {
  const t = useTranslations('shell');
  const mod = useModKey();
  const title = usePassedTitle();
  return (
    <header className="sticky top-0 z-20 border-b border-zinc-800/70 bg-zinc-950">
      <BarBeams />
      <div className="relative mx-auto flex h-16 max-w-[1440px] items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-8">
        <Link
          href={addresses.home}
          className="flex min-h-11 shrink-0 items-center rounded-md sm:hidden"
          aria-label={t('home')}
        >
          <Logo className="h-7 w-auto" title={null} />
        </Link>
        <span
          aria-hidden
          data-passed-title
          className={`hidden min-w-0 shrink truncate font-[family-name:var(--font-display)] text-[19px] text-zinc-50 transition-[max-width,opacity] duration-200 md:block ${title === '' ? 'max-w-0 opacity-0' : 'max-w-[34%] opacity-100'}`}
        >
          {title}
        </span>
        <button
          type="button"
          onClick={onSearch}
          title={t('search.title', { mod })}
          aria-label={t('search.name', { mod })}
          className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-zinc-800 bg-second px-3 text-left text-[13px] text-zinc-500 hover:border-zinc-600 hover:text-zinc-300 sm:max-w-[560px]"
        >
          <Search size={15} className="shrink-0" aria-hidden />
          <span className="truncate sm:hidden">{t('search.short')}</span>
          <span className="hidden truncate sm:inline">{t('search.long')}</span>
          <span className="kbd ml-auto max-md:hidden" aria-hidden>
            {t('search.keys', { mod })}
          </span>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={menu.onActions}
            title={t('actions.name', { mod })}
            aria-label={t('actions.name', { mod })}
            className="hidden h-9 items-center gap-2 rounded-full px-3 text-[13px] text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100 lg:flex"
          >
            <Command size={15} aria-hidden /> {t('actions.button')}
          </button>
          <Button
            onClick={onTimer}
            title={t('timer.title')}
            icon={<Timer size={15} />}
            className="shrink-0 max-sm:px-3"
          >
            <span className="sm:hidden">{t('timer.short')}</span>
            <span className="hidden sm:inline">{t('timer.start')}</span>
          </Button>
          {/* Room the old app leaves here for the controls of the site it can run inside. Without it, all would move. */}
          <span aria-hidden className="hidden items-center gap-1 xl:flex">
            <span />
            <span />
            <span />
          </span>
          <div className="flex items-center gap-1 sm:hidden">
            <SaveState look="bar" />
            <ProfileMenu side="bottom" look="icon" {...menu} />
          </div>
        </div>
      </div>
    </header>
  );
}
