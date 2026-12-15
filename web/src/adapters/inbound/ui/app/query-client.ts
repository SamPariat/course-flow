import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { ApiError } from "../../../../domain/errors/api-error";

/** How many times a request that failed for a server or network reason is tried again. */
const MAX_RETRIES = 2;

/** Error code the server uses when the session is missing or has ended. */
const NOT_SIGNED_IN = "not_signed_in";

/**
 * Tells whether a failed request is worth repeating: only server and network trouble is.
 * A refusal (wrong password, no permission, not found) would just fail the same way again.
 *
 * @param failureCount - How many times it has failed so far.
 * @param error - What went wrong.
 * @returns True to try again.
 */
function shouldRetry(failureCount: number, error: Error): boolean {
  if (!ApiError.is(error) || (error.status !== 0 && error.status < 500)) {
    return false;
  }
  return failureCount < MAX_RETRIES;
}

/**
 * Creates the query client. The server is the only source of truth, so nothing is kept:
 * data is always stale and is dropped as soon as no screen uses it. There is no persister.
 *
 * @param onNotSignedIn - Called when any request finds the session gone, so the app can send
 *   the person to the sign-in page. Optional because tests do not need it.
 * @returns The client.
 */
export function createQueryClient(onNotSignedIn?: () => void): QueryClient {
  const handle = (error: Error): void => {
    if (ApiError.is(error) && error.code === NOT_SIGNED_IN) {
      onNotSignedIn?.();
    }
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: { queries: { staleTime: 0, gcTime: 0, retry: shouldRetry } },
  });
}
