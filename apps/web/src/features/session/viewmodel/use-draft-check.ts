'use client';

import { useContainer } from '@/shared/providers/container-context';

/**
 * Says, when asked, whether text is kept from a screen that has been left. Every `Drafts` of the app is asked here.
 */
export function useDraftCheck(): () => boolean {
  const { materialDrafts, importDrafts } = useContainer();
  return () => !materialDrafts.isEmpty || !importDrafts.isEmpty;
}
