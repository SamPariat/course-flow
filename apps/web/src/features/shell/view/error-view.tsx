'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { addresses } from '../viewmodel/use-navigation';
import { useReportError } from '../viewmodel/use-report-error';

interface ErrorViewProps {
  readonly error: Error;
  /** Draws the page again. */
  retry(): void;
}

/** In place of a page that could not be drawn, as the old app's. */
export function ErrorView({ error, retry }: Readonly<ErrorViewProps>) {
  const t = useTranslations('error-page');
  useReportError(error);
  return (
    <div
      role="alert"
      className="mx-auto my-16 max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-500/30 dark:bg-red-500/10"
    >
      <TriangleAlert className="mx-auto mb-3 text-red-600 dark:text-red-400" size={22} aria-hidden />
      <h1 className="text-base font-semibold">{t('title')}</h1>
      <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-300">{t('body', { message: error.message })}</p>
      <div className="mt-4 flex justify-center gap-2">
        <button
          type="button"
          className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900"
          onClick={() => {
            retry();
          }}
        >
          {t('retry')}
        </button>
        {/* A whole new load: what is in memory may be what broke. */}
        <a
          className="rounded-lg bg-accent-600 px-3 py-1.5 text-sm font-semibold text-white"
          href={addresses.home.pathname}
        >
          {t('home')}
        </a>
      </div>
    </div>
  );
}
