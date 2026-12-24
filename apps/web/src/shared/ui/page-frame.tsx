import type { ReactNode } from 'react';

import { Logo } from './logo';
import { PageBeams } from './page-beams';
import { Waves } from './waves';

/** Where a page's own content sits, inside the shell or, signed out, alone. The skip link and page changes focus it. */
export function PageFrame({ children }: { readonly children: ReactNode }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-[1440px] px-3 py-5 outline-none sm:px-5 lg:px-8 lg:py-7"
    >
      {children}
    </main>
  );
}

interface ScreenFrameProps {
  /** The page's heading, beside the logo. */
  readonly title: string;
  readonly children?: ReactNode;
}

/** A whole screen with nothing but a message or a small form, such as while the app loads. */
export function ScreenFrame({ title, children }: Readonly<ScreenFrameProps>) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PageBeams />
      <main className="mx-auto flex w-full max-w-[452px] flex-1 flex-col justify-center px-4 py-8">
        <div className="mb-4 flex items-center gap-2.5">
          <Logo className="h-8 w-auto shrink-0" />
          <h1 className="text-[16px] font-semibold text-zinc-100">{title}</h1>
        </div>
        {children}
      </main>
      <Waves place="foot" className="h-[90px] w-full shrink-0 md:h-[150px]" />
    </div>
  );
}
