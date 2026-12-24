import {
  infiniteQueryOptions,
  mutationOptions,
  type Query,
  type QueryClient,
  queryOptions,
} from '@tanstack/react-query';

import type { SavedMutation, SavedQuery } from '@/shared/graphql/saved-operation';

import type { ApiError } from './api-error';
import type { GraphQLClient } from './graphql-client';
import type { SessionGate } from './session-gate';

/** Turns saved operations into TanStack options. Cache keys and what goes stale come from here and nowhere else. */
export class GraphQLQueryAdapter {
  readonly #client: GraphQLClient;
  readonly #queries: QueryClient;
  readonly #gate: SessionGate;
  readonly #firstCursor: string | null = null;

  public constructor(client: GraphQLClient, queries: QueryClient, gate: SessionGate) {
    this.#client = client;
    this.#queries = queries;
    this.#gate = gate;
  }

  public query<Result, Variables>(operation: SavedQuery<Result, Variables>, variables: Variables) {
    // eslint-disable-next-line @tanstack/query/exhaustive-deps -- the hash stands for the operation, and the client is the app's one.
    return queryOptions<Result, ApiError>({
      queryKey: ['graphql', operation.hash, variables],
      queryFn: async ({ signal }) => this.#client.query(operation, variables, signal),
      meta: { reads: operation.reads },
      enabled: !this.#gate.isSignedOut,
    });
  }

  /** A list that comes in pages. `variables` says how to ask from a cursor, and `cursorOf` where the next one starts. */
  public pages<Result, Variables>(
    operation: SavedQuery<Result, Variables>,
    variables: (after: string | null) => Variables,
    cursorOf: (page: Result) => string | null,
  ) {
    // eslint-disable-next-line @tanstack/query/exhaustive-deps -- the hash stands for the operation, and the client is the app's one.
    return infiniteQueryOptions({
      queryKey: ['graphql', operation.hash, variables(null), 'pages'],
      queryFn: async ({ pageParam, signal }) => this.#client.query(operation, variables(pageParam), signal),
      initialPageParam: this.#firstCursor,
      getNextPageParam: (page: Result) => cursorOf(page),
      meta: { reads: operation.reads },
      enabled: !this.#gate.isSignedOut,
    });
  }

  public mutation<Result, Variables>(operation: SavedMutation<Result, Variables>) {
    return mutationOptions<Result, ApiError, Variables>({
      // Not "online": a change must not wait in the dark and be sent long after the click.
      networkMode: 'always',
      retry: false,
      // The cache is brought up to date here, not in a callback, which a view model would replace with its own.
      mutationFn: async (variables) => {
        let hasSucceeded = false;
        try {
          const result = await this.#client.mutate(operation, variables);
          hasSucceeded = true;
          return result;
        } finally {
          // Also after a failure: an answer that was lost says nothing about whether the change happened.
          await this.#refresh(operation.affects, hasSucceeded);
        }
      },
    });
  }

  async #refresh(affects: readonly string[], shouldWait: boolean): Promise<void> {
    const affected = {
      predicate: (query: Query) => {
        const reads = query.meta?.['reads'];
        return Array.isArray(reads) && affects.some((type) => reads.includes(type));
      },
    };
    // A load that is under way may answer with what was there before.
    await this.#queries.cancelQueries(affected);
    const refetched = this.#queries.invalidateQueries(affected);
    if (shouldWait) await refetched;
  }
}
