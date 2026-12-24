'use client';

import { useSession } from '@/features/session/viewmodel/use-session';
import { PageBeams } from '@/shared/ui/page-beams';
import { PageFrame } from '@/shared/ui/page-frame';

import { AppShell } from './app-shell';
import { NotFoundContent } from './not-found-content';

/** Inside the shell for somebody signed in, and alone for everybody else. */
export function NotFoundPage() {
  const { status } = useSession();
  if (status === 'signed-in') {
    return (
      <AppShell>
        <NotFoundContent />
      </AppShell>
    );
  }
  return (
    <>
      <PageBeams />
      <PageFrame>
        <NotFoundContent />
      </PageFrame>
    </>
  );
}
