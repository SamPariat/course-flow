'use client';

import { useEffect } from 'react';

import { useContainer } from '@/shared/providers/container-context';

/** Reports a page that could not be drawn. The logger leaves the message out. */
export function useReportError(error: unknown): void {
  const { logger } = useContainer();
  useEffect(() => {
    logger.thrown('render_failed', error);
  }, [logger, error]);
}
