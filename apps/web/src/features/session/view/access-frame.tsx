import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Logo, Tagline } from '@/shared/ui/logo';
import { PageBeams } from '@/shared/ui/page-beams';
import { Waves } from '@/shared/ui/waves';

interface AccessFrameProps {
  readonly lead: string;
  /** What stands under the card. */
  readonly below?: ReactNode;
  readonly children: ReactNode;
}

/** The old app's sign-in screen around its card, used by every page that lets somebody in. */
export function AccessFrame({ lead, below, children }: AccessFrameProps) {
  const t = useTranslations('session.signIn');
  return (
    <div className="flex min-h-dvh flex-col">
      <PageBeams />
      {/* Not a <main>: the depth of cards inside the app hangs on that tag, and the old sign-in card is flat. */}
      <div role="main" className="mx-auto flex w-full max-w-[392px] flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-6 text-center">
          <h1 className="mx-auto w-[200px]">
            <Logo className="h-auto w-full" />
          </h1>
          <Tagline className="mt-2" />
          <p className="mt-3 text-[13px] text-zinc-400">{lead}</p>
        </div>
        <div className="card p-4">{children}</div>
        {below}
        <p className="mt-2">
          <Link href="/" className="inline-flex h-9 items-center text-[12.5px] text-accent-400 hover:underline">
            {t('about')}
          </Link>
        </p>
      </div>
      {/* In the flow of the page, under the words, so it can never run behind them. */}
      <Waves place="foot" className="h-[90px] w-full shrink-0 md:h-[150px]" />
    </div>
  );
}
