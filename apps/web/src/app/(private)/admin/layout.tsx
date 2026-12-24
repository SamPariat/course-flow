import type { ReactNode } from 'react';

import { Messages } from '@/shared/i18n/messages';

export default function AdminLayout({ children }: { readonly children: ReactNode }) {
  return <Messages of={['admin', 'ui', 'errors', 'not-found']}>{children}</Messages>;
}
