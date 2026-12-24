import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { JsonLd } from '@/features/seo/view/json-ld';
import { publicSiteViewModel } from '@/features/seo/viewmodel/public-site-view-model';
import { Logo } from '@/shared/ui/logo';
import { Waves } from '@/shared/ui/waves';

import { catalogueViewModel } from '../viewmodel/catalogue-view-model';

const WRAP = 'mx-auto w-full max-w-[1280px] px-5 sm:px-8';

interface Crumb {
  readonly name: string;
  readonly path: '/' | '/courses' | `/courses/${string}` | `/syllabus/${string}`;
  /** Names from the catalogue are not translated. */
  readonly isContent?: boolean;
}

interface CatalogueShellProps {
  /** The way from the welcome page to this one. The last is the page itself. */
  readonly trail: readonly Crumb[];
  readonly children: ReactNode;
}

/** What surrounds every page of the catalogue. */
export function CatalogueShell({ trail, children }: CatalogueShellProps) {
  const t = useTranslations('catalogue');
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-zinc-800/70">
        <div className={`${WRAP} flex h-[72px] items-center gap-4`}>
          <Link
            href="/"
            prefetch={false}
            aria-label={publicSiteViewModel.name}
            translate="no"
            className="flex min-h-11 items-center"
          >
            <Logo className="h-9 w-auto" title={null} />
          </Link>
          <nav className="ml-auto">
            <Link
              href={catalogueViewModel.address.courses}
              prefetch={false}
              className="inline-flex h-11 items-center px-3 text-[14px] text-zinc-300 hover:text-zinc-50"
            >
              {t('courses')}
            </Link>
          </nav>
        </div>
      </header>
      <main className={`${WRAP} flex-1 py-8`}>
        <nav aria-label={t('breadcrumb')} className="mb-3">
          <ol className="flex flex-wrap gap-x-3 text-[12.5px] text-zinc-400">
            {trail.map((crumb, index) => (
              <li key={crumb.path} translate={crumb.isContent === true ? 'no' : undefined}>
                <Link
                  href={{ pathname: crumb.path }}
                  prefetch={false}
                  aria-current={index === trail.length - 1 ? 'page' : undefined}
                  className="inline-flex min-h-8 items-center hover:text-zinc-100 aria-[current=page]:text-zinc-500"
                >
                  {crumb.name}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
        {children}
      </main>
      <Waves place="foot" className="h-[90px] w-full shrink-0 md:h-[150px]" />
      <JsonLd text={publicSiteViewModel.breadcrumbData(trail)} />
    </div>
  );
}
