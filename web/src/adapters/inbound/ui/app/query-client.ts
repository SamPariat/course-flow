import { QueryClient } from "@tanstack/react-query";

/**
 * Creates the query client. The server is the only source of truth, so nothing is kept:
 * data is always stale and is dropped as soon as no screen uses it. There is no persister.
 *
 * @returns The client.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 0, gcTime: 0 } },
  });
}
