import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { PrivateArea } from '@/features/shell/view/private-area';
import { Messages } from '@/shared/i18n/messages';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Every page that shows a person their own things. */
export default function PrivateLayout({ children }: { readonly children: ReactNode }) {
  return (
    <Messages of={['shell', 'ui', 'errors', 'error-page', 'not-found']}>
      <PrivateArea>{children}</PrivateArea>
    </Messages>
  );
}
