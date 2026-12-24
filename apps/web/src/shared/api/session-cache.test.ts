import { MutationObserver, QueryClient, QueryObserver, queryOptions } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { SessionCache } from './session-cache';
import { SessionGate } from './session-gate';

const session = queryOptions<{ signedIn: boolean }>({ queryKey: SessionCache.key });
const marks = queryOptions<string>({ queryKey: ['private'] });
const slow = queryOptions<string>({ queryKey: ['slow'] });

async function setUp() {
  const queries = new QueryClient();
  const gate = new SessionGate();
  new SessionCache(queries).follow(gate);
  queries.setQueryData(session.queryKey, { signedIn: true });
  queries.setQueryData(marks.queryKey, 'secret marks');
  await new MutationObserver(queries, { mutationFn: async (code: string) => code }).mutate('ABCD');
  return { queries, gate };
}

describe('SessionCache', () => {
  it('drops everything that was cached at sign-out, and says signed out', async () => {
    const { queries, gate } = await setUp();
    gate.signedOut();
    expect(queries.getQueryData(marks.queryKey)).toBeUndefined();
    expect(queries.getMutationCache().getAll()).toHaveLength(0);
    expect(queries.getQueryData(session.queryKey)).toEqual({ signedIn: false });
  });

  it('keeps nothing of the person before when somebody signs in', async () => {
    const { queries, gate } = await setUp();
    gate.signedIn();
    expect(queries.getQueryData(marks.queryKey)).toBeUndefined();
    expect(queries.getQueryData(session.queryKey)).toEqual({ signedIn: true });
  });

  it('does not let a request under way fill the cache after sign-out', async () => {
    const { queries, gate } = await setUp();
    const answer = Promise.withResolvers<string>();
    const observer = new QueryObserver(queries, { ...slow, queryFn: async () => answer.promise });
    const stop = observer.subscribe(vi.fn());
    gate.signedOut();
    answer.resolve('late');
    await Promise.resolve();
    expect(queries.getQueryData(slow.queryKey)).toBeUndefined();
    stop();
  });

  it('drops everything when somebody else turns out to be signed in, and asks again for what is on screen', async () => {
    const { queries, gate } = await setUp();
    gate.identify('one');
    const asked = vi.fn(async () => 'theirs');
    const observer = new QueryObserver(queries, { ...slow, queryFn: asked });
    const stop = observer.subscribe(vi.fn());
    await vi.waitFor(() => {
      expect(observer.getCurrentResult().data).toBe('theirs');
    });
    gate.identify('two');
    expect(observer.getCurrentResult().data).toBeUndefined();
    expect(queries.getQueryData(marks.queryKey)).toBeUndefined();
    expect(queries.getMutationCache().getAll()).toHaveLength(0);
    await vi.waitFor(() => {
      expect(asked).toHaveBeenCalledTimes(2);
    });
    stop();
  });

  it('says signed out also where the session was never read, so that the page leaves', async () => {
    const queries = new QueryClient();
    const gate = new SessionGate();
    new SessionCache(queries).follow(gate);
    gate.signedOut();
    expect(queries.getQueryData(session.queryKey)).toEqual({ signedIn: false });
  });
});
