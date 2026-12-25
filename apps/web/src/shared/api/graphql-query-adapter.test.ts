import { InfiniteQueryObserver, MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import {
  FeatureFlagsDocument,
  InvitesDocument,
  PeopleDocument,
  RestorePersonDocument,
} from '@/shared/graphql/documents.gen';

import { ApiStandIn } from './api-stand-in';
import { GraphQLClient } from './graphql-client';
import { GraphQLQueryAdapter } from './graphql-query-adapter';

/** A whole answer for every operation used here. */
const answer = {
  featureFlags: [],
  invites: [],
  people: { nodes: [], total: 0, endCursor: null },
  restorePerson: {
    id: '1',
    displayName: 'Ben',
    email: 'ben@example.com',
    role: 'STUDENT',
    status: 'ACTIVE',
    emailConfirmed: true,
    joinedAt: '2026-10-01T00:00:00Z',
    lastSeenAt: null,
    courses: [],
  },
};

function setUp(respond: ConstructorParameters<typeof ApiStandIn>[0] = () => ({ status: 200, data: { data: answer } })) {
  const api = new ApiStandIn(respond);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const adapter = new GraphQLQueryAdapter(new GraphQLClient(api.caller), queries, api.gate);
  const sentHashes = () => api.sent.map((config) => /"sha256Hash":"(\w+)"/.exec(String(config.data))?.[1]);
  const mutate = async () => new MutationObserver(queries, adapter.mutation(RestorePersonDocument)).mutate({ id: '1' });
  return { api, queries, adapter, sentHashes, mutate };
}

describe('GraphQLQueryAdapter', () => {
  it('refetches what is on screen and reads an affected type, a nested one too, and nothing else', async () => {
    const { queries, adapter, sentHashes, mutate } = setUp();
    // Flags name people in their exceptions; invites do not.
    const flags = new QueryObserver(queries, adapter.query(FeatureFlagsDocument, {}));
    const invites = new QueryObserver(queries, adapter.query(InvitesDocument, {}));
    const stop = [flags.subscribe(vi.fn()), invites.subscribe(vi.fn())];
    await vi.waitFor(() => {
      expect(sentHashes()).toHaveLength(2);
    });
    await mutate();
    expect(sentHashes().slice(2)).toEqual([RestorePersonDocument.hash, FeatureFlagsDocument.hash]);
    for (const unsubscribe of stop) unsubscribe();
  });

  it('marks what is not on screen stale, without fetching it', async () => {
    const { queries, adapter, sentHashes, mutate } = setUp();
    await queries.query(adapter.query(FeatureFlagsDocument, {}));
    await queries.query(adapter.query(InvitesDocument, {}));
    await mutate();
    expect(sentHashes()).toHaveLength(3);
    const stale = queries
      .getQueryCache()
      .getAll()
      .filter((query) => query.state.isInvalidated);
    expect(stale.map((query) => query.queryKey[1])).toEqual([FeatureFlagsDocument.hash]);
  });

  it('asks again after a mutation whose answer was lost, for it may have happened', async () => {
    let isLost = false;
    const { queries, adapter, mutate } = setUp(() => (isLost ? 'lost' : { status: 200, data: { data: answer } }));
    await queries.query(adapter.query(FeatureFlagsDocument, {}));
    isLost = true;
    await expect(mutate()).rejects.toMatchObject({ code: 'UNREACHABLE' });
    expect(queries.getQueryCache().getAll()[0]?.state.isInvalidated).toBe(true);
  });

  it('does not let a first load that was under way pass for an answer after the change', async () => {
    const first = Promise.withResolvers<string>();
    let loads = 0;
    const { queries, adapter, mutate } = setUp(async (config) => {
      if (String(config.data).includes(FeatureFlagsDocument.hash) && ++loads === 1) {
        await first.promise;
      }
      // The number of the load, as a name, so that the two answers can be told apart.
      const featureFlags = [{ name: 'MOCK_TESTS', enabled: false, updatedAt: String(loads), exceptions: [] }];
      return { status: 200, data: { data: { ...answer, featureFlags } } };
    });
    const flags = new QueryObserver(queries, adapter.query(FeatureFlagsDocument, {}));
    const unsubscribe = flags.subscribe(vi.fn());
    await vi.waitFor(() => {
      expect(loads).toBe(1);
    });
    await mutate();
    first.resolve('');
    await vi.waitFor(() => {
      expect(flags.getCurrentResult().data?.featureFlags[0]?.updatedAt).toBe('2');
    });
    unsubscribe();
  });

  it('loads page after page, and reads the same types on each', async () => {
    const { api, queries, adapter } = setUp((config) => ({
      status: 200,
      data: {
        data: { people: { nodes: [], total: 0, endCursor: String(config.data).includes('next') ? null : 'next' } },
      },
    }));
    const pages = new InfiniteQueryObserver(
      queries,
      adapter.pages(
        PeopleDocument,
        (after) => ({ first: 50, after }),
        ({ people }) => people.endCursor,
      ),
    );
    const unsubscribe = pages.subscribe(vi.fn());
    await vi.waitFor(() => {
      expect(pages.getCurrentResult().hasNextPage).toBe(true);
    });
    await pages.fetchNextPage();
    expect(pages.getCurrentResult().hasNextPage).toBe(false);
    expect(api.body(1)).toMatchObject({ variables: { first: 50, after: 'next' } });
    expect(queries.getQueryCache().getAll()[0]?.meta).toEqual({ reads: PeopleDocument.reads });
    unsubscribe();
  });

  it('takes what a mutation answered for what there is, and waits for nothing', async () => {
    let isStuck = false;
    const stuck = Promise.withResolvers<string>();
    const { queries, adapter, sentHashes } = setUp(async (config) => {
      // Reading what else is affected never ends.
      if (isStuck && String(config.data).includes(FeatureFlagsDocument.hash)) await stuck.promise;
      return { status: 200, data: { data: answer } };
    });
    const flags = adapter.query(FeatureFlagsDocument, {});
    const people = adapter.query(PeopleDocument, { first: 50, after: null });
    const observers = [new QueryObserver(queries, flags), new QueryObserver(queries, people)];
    const stop = observers.map((observer) => observer.subscribe(vi.fn()));
    await vi.waitFor(() => {
      expect(sentHashes()).toHaveLength(2);
    });
    isStuck = true;
    const mutation = adapter.mutation(RestorePersonDocument, ({ restorePerson }, _variables, cache) => {
      cache.put(people, () => ({ people: { nodes: [restorePerson], total: 1, endCursor: null } }));
    });
    await new MutationObserver(queries, mutation).mutate({ id: '1' });
    expect(queries.getQueryData(people.queryKey)?.people.total).toBe(1);
    expect(sentHashes().filter((hash) => hash === PeopleDocument.hash)).toHaveLength(1);
    for (const unsubscribe of stop) unsubscribe();
    stuck.resolve('');
  });

  it('asks for nothing once signed out', () => {
    const { api, adapter } = setUp();
    api.gate.signedOut();
    expect(adapter.query(InvitesDocument, {}).enabled).toBe(false);
  });
});
