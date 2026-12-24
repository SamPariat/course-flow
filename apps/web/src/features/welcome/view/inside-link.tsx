'use client';

import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useHasBeenInside, useWayIn } from '../viewmodel/use-welcome-view-model';

/** The large button into the site. */
export function InsideLink({ first }: { readonly first: 'startJourney' | 'getStarted' }) {
  const t = useTranslations('welcome');
  const isInside = useHasBeenInside();
  const wayIn = useWayIn();
  return (
    <a
      href={wayIn.href}
      className="inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-accent-600 bg-accent-600 px-7 text-[15px] font-semibold text-zinc-100 transition-colors hover:border-accent-700 hover:bg-accent-700"
    >
      {}
      {t(isInside ? 'continueStudying' : first)} <ArrowRight size={17} aria-hidden className="go-arrow" />
    </a>
  );
}
