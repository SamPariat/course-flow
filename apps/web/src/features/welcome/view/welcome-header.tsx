'use client';

import { ArrowRight, Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import { useHasBeenInside, useWayIn } from '../viewmodel/use-welcome-view-model';

import { SectionButtons } from './section-buttons';
import { sectionScroll } from './section-scroll';

interface WelcomeHeaderProps {
  /** The logo, drawn on the server so its shapes are not sent twice. */
  readonly brand: ReactNode;
  readonly name: string;
}

export function WelcomeHeader({ brand, name }: WelcomeHeaderProps) {
  const t = useTranslations('welcome');
  const isInside = useHasBeenInside();
  const wayIn = useWayIn();
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/70 bg-zinc-950/95">
      <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center gap-4 px-5 sm:px-8">
        <a
          href="#home"
          aria-label={name}
          translate="no"
          onClick={(event) => {
            event.preventDefault();
            close();
            sectionScroll.to('home');
          }}
          style={{ '--glint-wait': '1.1s' }}

          className="glint-now flex min-h-11 shrink-0 items-center"
        >
          {brand}
        </a>
        <nav aria-label={t('pageSections')} className="ml-8 hidden items-center gap-2 md:flex">
          <SectionButtons
            onChoose={close}
            className="h-11 border-b-2 border-transparent px-3 text-[14px] text-zinc-300 transition-colors hover:text-zinc-50 aria-[current=true]:border-accent-500 aria-[current=true]:text-zinc-50"
          />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {!wayIn.isSignedIn && (
            <a
              href={wayIn.href}
              className="inline-flex h-11 items-center rounded-full border border-zinc-700 px-4 text-[14px] font-medium hover:border-zinc-500 sm:px-5"
            >
              {t('signIn')}
            </a>
          )}
          <a
            href={wayIn.href}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-accent-600 px-4 text-[14px] font-semibold hover:bg-accent-700 sm:px-5"
          >
            {isInside ? t('open') : t('getStarted')} <ArrowRight size={15} aria-hidden className="max-sm:hidden" />
          </a>
          <button
            type="button"
            aria-label={t('menu')}
            aria-expanded={open}
            onClick={() => {
              setOpen((was) => !was);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-200 hover:bg-white/[0.06] md:hidden"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      {open && (
        <nav
          aria-label={t('pageSections')}
          className="mx-auto flex w-full max-w-[1280px] flex-col px-5 pb-3 sm:px-8 md:hidden"
        >
          <SectionButtons
            onChoose={close}
            className="h-11 text-left text-[15px] text-zinc-300 aria-[current=true]:text-accent-400"
          />
        </nav>
      )}
    </header>
  );
}
