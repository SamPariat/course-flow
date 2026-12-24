'use client';

import { useEffect, useState } from 'react';

import { useContainer } from '@/shared/providers/container-context';

import type { LinkSecret } from '../model/browser-page';

/** The secret of the link that opened this page. It can only be read in the browser, so at first it is not known. */
export function usePageSecret(): { readonly isRead: boolean; readonly secret: LinkSecret | undefined } {
  const { page } = useContainer();
  const [read, setRead] = useState<{ readonly secret: LinkSecret | undefined }>();

  useEffect(() => {
    const look = () => {
      page.readSecret(setRead);
    };
    look();
    // Another link pasted into the same tab only changes what follows the `#`.
    addEventListener('hashchange', look);
    return () => {
      removeEventListener('hashchange', look);
    };
  }, [page]);

  return { isRead: read !== undefined, secret: read?.secret };
}
