import { describe, expect, it } from 'vitest';

import { z } from '@/shared/config/zod';
import type { SavedMutation, SavedQuery } from '@/shared/graphql/saved-operation';

import { ApiStandIn } from './api-stand-in';
import { GraphQLClient } from './graphql-client';

const read: SavedQuery<{ thing: string }, { id: string }> = {
  hash: 'aa',
  name: 'Thing',
  reads: ['Thing'],
  answer: z.object({ thing: z.string() }),
};
const write: SavedMutation<{ drop: boolean }, { id: string }> = {
  hash: 'bb',
  name: 'Drop',
  affects: ['Thing'],
  answer: z.object({ drop: z.boolean() }),
};

function setUp(respond: ConstructorParameters<typeof ApiStandIn>[0]) {
  const api = new ApiStandIn(respond);
  return { api, client: new GraphQLClient(api.caller) };
}

const ok = (data: unknown) => () => ({ status: 200, data: { data } });
const refusal = (code: string, extensions: object = {}) => ({
  errors: [{ message: 'for developers', extensions: { code, ...extensions } }],
  data: null,
});

describe('GraphQLClient', () => {
  it('sends the hash and the variables, never the text', async () => {
    const { api, client } = setUp(ok({ thing: 'x' }));
    await expect(client.query(read, { id: '1' })).resolves.toEqual({ thing: 'x' });
    expect(api.body()).toEqual({
      extensions: { persistedQuery: { version: 1, sha256Hash: 'aa' } },
      variables: { id: '1' },
      operationName: 'Thing',
    });
    expect(api.sent[0]?.url).toBe('/api/graphql');
    expect(api.sent[0]?.headers.get('X-Request-Id')).toBe('request-1');
  });

  it('turns the code and the fields into an ApiError, and logs no message', async () => {
    const fields = [{ field: 'input.label', rule: 'required' }];
    const { api, client } = setUp(() => ({ status: 200, data: refusal('INVALID_INPUT', { fields }) }));
    await expect(client.mutate(write, { id: '1' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      requestId: 'request-1',
      fields,
    });
    expect(api.logged()).toMatchObject([{ errorCode: 'INVALID_INPUT' }]);
    expect(JSON.stringify(api.logged())).not.toContain('for developers');
  });

  it.each([
    ['a page', '<html>waking</html>'],
    ['no data', {}],
    ['data that is null', { data: null }],
    ['errors of the wrong shape', { errors: 'no' }],
  ])('refuses %s', async (_name, data) => {
    const { client } = setUp(() => ({ status: 200, data }));
    await expect(client.query(read, { id: '1' })).rejects.toMatchObject({ code: 'UNEXPECTED_ANSWER', status: 200 });
  });

  it.each([
    ['of another shape', { other: 'x' }],
    ['with a field of another kind', { thing: 5 }],
    ['with nothing where something must be', { thing: null }],
  ])('refuses an answer %s', async (_name, data) => {
    const { client } = setUp(ok(data));
    await expect(client.query(read, { id: '1' })).rejects.toMatchObject({ code: 'UNEXPECTED_ANSWER', status: 200 });
  });

  it('closes the gate on a 401 in the middle of use', async () => {
    const { api, client } = setUp(() => ({ status: 401, data: refusal('SIGNED_OUT') }));
    await expect(client.query(read, { id: '1' })).rejects.toMatchObject({ code: 'SIGNED_OUT', status: 401 });
    expect(api.gate.isSignedOut).toBe(true);
  });

  it('drops an answer that arrives after sign-out', async () => {
    const { api, client } = setUp(async () => {
      api.gate.signedOut();
      return { status: 200, data: { data: { thing: 'private' } } };
    });
    await expect(client.query(read, { id: '1' })).rejects.toMatchObject({ name: 'CanceledError' });
  });

  it.each(['lost before sending', 'lost after sending'])('does not send a mutation %s twice', async () => {
    const { api, client } = setUp(() => 'lost');
    await expect(client.mutate(write, { id: '1' })).rejects.toMatchObject({ code: 'UNREACHABLE' });
    expect(api.sent).toHaveLength(1);
  });

  it('sends a double click once', async () => {
    const { api, client } = setUp(ok({ drop: true }));
    await Promise.all([client.mutate(write, { id: '1' }), client.mutate(write, { id: '1' })]);
    await client.mutate(write, { id: '2' });
    expect(api.sent).toHaveLength(2);
  });
});
