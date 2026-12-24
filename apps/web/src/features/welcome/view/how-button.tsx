'use client';

import { useTranslations } from 'next-intl';

import { useOldAddressRedirect } from '../viewmodel/use-welcome-view-model';

import { sectionScroll } from './section-scroll';

export function HowButton() {
  const t = useTranslations('welcome');
  // The old app's addresses all arrive on this page.
  useOldAddressRedirect();
  return (
    <button
      type="button"
      onClick={() => {
        sectionScroll.to('how');
      }}
      className="inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-zinc-700 px-7 text-[15px] font-medium text-zinc-100 transition-colors hover:border-zinc-500 hover:bg-white/[0.04]"
    >
      {t('seeHow')}
    </button>
  );
}
