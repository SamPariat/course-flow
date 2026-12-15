import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { TOKENS } from "../../../../application/services";
import type { IMe } from "../../../../domain/account/types";
import { useService } from "./container-context";

/** Query key of the signed-in person. */
export const ME_KEY = ["me"] as const;

/**
 * Asks the server who is signed in. Every screen that needs the session shares this query.
 *
 * @returns The query result.
 */
export function useMeQuery(): UseQueryResult<IMe> {
  const load = useService(TOKENS.loadCurrentUser);
  return useQuery({ queryKey: ME_KEY, queryFn: (): Promise<IMe> => load.execute() });
}
