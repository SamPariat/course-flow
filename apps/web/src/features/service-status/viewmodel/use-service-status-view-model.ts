'use client';

import { queryOptions, useQuery } from '@tanstack/react-query';

import { useContainer } from '@/shared/providers/container-context';

export interface ServiceStatusViewModel {
  readonly state: 'connected' | 'unavailable' | 'waking';
}

export function useServiceStatusViewModel(): ServiceStatusViewModel {
  const { serviceStatus } = useContainer();
  const { isPending, isError } = useQuery(
    queryOptions({
      queryKey: ['service-status', serviceStatus],
      queryFn: async ({ signal }) => serviceStatus.read(signal),
    }),
  );

  if (isPending) return { state: 'waking' };
  return { state: isError ? 'unavailable' : 'connected' };
}
