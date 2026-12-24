import axios from 'axios';
import { describe, expect, it } from 'vitest';

import { z } from '@/shared/config/zod';

import { ApiError } from './api-error';
import { ApiStandIn } from './api-stand-in';

const answer = z.object({ status: z.literal('ok') });

function setUp(respond: ConstructorParameters<typeof ApiStandIn>[0]) {
  const api = new ApiStandIn(respond);
  return { api, client: api.rest };
}

async function failureOf(request: Promise<unknown>): Promise<unknown> {
  try {
    await request;
  } catch (error) {
    return error;
  }
  throw new Error('expected the request to fail');
}

describe('RestClient', () => {
  it('sends a request id and returns the checked answer', async () => {
    const { api, client } = setUp(() => ({ status: 200, data: { status: 'ok' } }));
    await expect(client.get('/status', answer)).resolves.toEqual({ status: 'ok' });
    expect(api.sent[0]?.headers.get('X-Request-Id')).toBe('request-1');
    expect(api.logged()).toHaveLength(0);
  });

  it("keeps the API's own reason and request id", async () => {
    const problem = { code: 'NOT_FOUND', message: 'There is nothing at this address.', requestId: 'from-api' };
    const { api, client } = setUp(() => ({ status: 404, data: problem }));
    const error = await failureOf(client.get('/nothing', answer));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ ...problem, status: 404, isWorthRetrying: false });
    expect(api.logged()).toMatchObject([
      { level: 'error', requestId: 'from-api', errorCode: 'NOT_FOUND', status: 404 },
    ]);
  });

  it.each([
    ['a waking API that answers with a page', 503, '<html>Service waking up</html>', true],
    ['too many requests', 429, {}, true],
    ['a refusal without a reason', 403, null, false],
    ['a good status with the wrong content', 200, { status: 'almost' }, false],
  ])('copes with %s', async (_name, status, data, isWorthRetrying) => {
    const { client } = setUp(() => ({ status, data }));
    const error = await failureOf(client.get('/status', answer));
    expect(error).toMatchObject({ code: 'UNEXPECTED_ANSWER', status, requestId: 'request-1', isWorthRetrying });
  });

  it('does not report a request the page itself cancelled', async () => {
    const { api, client } = setUp(() => {
      throw new axios.CanceledError('left the page');
    });
    await expect(client.get('/status', answer)).rejects.toBeInstanceOf(axios.CanceledError);
    expect(api.logged()).toHaveLength(0);
  });

  it('sends a JSON body with everything that changes something', async () => {
    const { api, client } = setUp(() => ({ status: 204 }));
    await client.delete('/sessions');
    await client.send('/device-links/redeem', { code: 'ABCD-EFGH' });
    expect(api.sent.map(({ method }) => method)).toEqual(['delete', 'post']);
    expect([api.body(0), api.body(1)]).toEqual([{}, { code: 'ABCD-EFGH' }]);
    expect(api.sent[0]?.headers.get('Content-Type')).toBe('application/json');
  });

  it('sends a double click once, and a later click again', async () => {
    const { api, client } = setUp(() => ({ status: 204 }));
    await Promise.all([client.send('/a', { code: '1' }), client.send('/a', { code: '1' })]);
    expect(api.sent).toHaveLength(1);
    await client.send('/a', { code: '1' });
    expect(api.sent).toHaveLength(2);
  });

  it('never sends a change again when the network drops after sending', async () => {
    const { api, client } = setUp(() => 'lost');
    const error = await failureOf(client.send('/a', {}));
    expect(error).toMatchObject({ code: 'UNREACHABLE' });
    expect(api.sent).toHaveLength(1);
  });

  it('keeps what was sent out of the error and the log', async () => {
    const { api, client } = setUp(() => 'lost');
    const error = await failureOf(client.send('/invites/accept', { token: 'very-secret' }));
    const everything = [error, error instanceof Error ? error.cause : undefined, api.logged()];
    expect(JSON.stringify(everything)).not.toContain('very-secret');
    expect(error).not.toHaveProperty('cause.config');
  });

  it('closes the gate when the session has ended', async () => {
    const problem = { code: 'SIGNED_OUT', message: '', requestId: 'r' };
    const { api, client } = setUp(() => ({ status: 401, data: problem }));
    await failureOf(client.get('/status', answer));
    expect(api.gate.isSignedOut).toBe(true);
  });

  it('changes something with PUT', async () => {
    const api = new ApiStandIn(() => ({ status: 204 }));
    await api.rest.put('/password', { a: 1 });
    expect([api.sent[0]?.method, api.sent[0]?.url, api.body()]).toEqual(['put', '/password', { a: 1 }]);
  });

  it.each([
    ['30', 30],
    ['soon', undefined],
  ])('keeps how long a refusal says to wait: %s', async (header, seconds) => {
    const api = new ApiStandIn(() => ({
      status: 429,
      data: { code: 'TOO_MANY_REQUESTS', message: 'm', requestId: 'r' },
      headers: { 'retry-after': header },
    }));
    await expect(api.rest.send('/session', {})).rejects.toMatchObject({ retryAfter: seconds });
  });
});
