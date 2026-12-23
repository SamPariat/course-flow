import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { LogEntry } from '@/shared/logging/log-entry';
import { Logger } from '@/shared/logging/logger';

import { ApiError } from './api-error';
import { RestClient } from './rest-client';

const answer = z.object({ status: z.literal('ok') });

function setUp(respond: (config: InternalAxiosRequestConfig) => { status: number; data: unknown }) {
  const sent: LogEntry[] = [];
  const logger = new Logger(
    {
      send: (_release, entries) => {
        sent.push(...entries);
      },
    },
    'web1',
    () => '/',
  );
  const http = axios.create({
    adapter: async (config) => {
      const response = { ...respond(config), statusText: '', headers: new AxiosHeaders(), config };
      if (response.status < 400) return response;
      throw new AxiosError('refused', 'ERR', config, null, response);
    },
  });
  const client = new RestClient(logger, http, () => 'request-1');
  const logged = () => {
    logger.flush();
    return sent;
  };
  return { client, logged };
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
    const { client, logged } = setUp((config) => {
      expect(config.headers.get('X-Request-Id')).toBe('request-1');
      return { status: 200, data: { status: 'ok' } };
    });
    await expect(client.get('/status', answer)).resolves.toEqual({ status: 'ok' });
    expect(logged()).toHaveLength(0);
  });

  it("keeps the API's own reason and request id", async () => {
    const problem = { code: 'NOT_FOUND', message: 'There is nothing at this address.', requestId: 'from-api' };
    const { client, logged } = setUp(() => ({ status: 404, data: problem }));
    const error = await failureOf(client.get('/nothing', answer));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ ...problem, status: 404, isWorthRetrying: false });
    expect(logged()).toMatchObject([{ level: 'error', requestId: 'from-api', errorCode: 'NOT_FOUND', status: 404 }]);
  });

  it.each([
    ['a waking API that answers with a page', 503, '<html>Service waking up</html>', true],
    ['too many requests', 429, {}, true],
    ['a refusal without a reason', 403, null, false],
  ])('copes with %s', async (_name, status, data, isWorthRetrying) => {
    const { client } = setUp(() => ({ status, data }));
    const error = await failureOf(client.get('/status', answer));
    expect(error).toMatchObject({ code: 'UNEXPECTED_ANSWER', status, requestId: 'request-1', isWorthRetrying });
  });

  it('refuses a good status with the wrong content', async () => {
    const { client } = setUp(() => ({ status: 200, data: { status: 'almost' } }));
    await expect(client.get('/status', answer)).rejects.toBeInstanceOf(ApiError);
  });

  it('does not report a request the page itself cancelled', async () => {
    const { client, logged } = setUp(() => {
      throw new axios.CanceledError('left the page');
    });
    await expect(client.get('/status', answer)).rejects.toBeInstanceOf(axios.CanceledError);
    expect(logged()).toHaveLength(0);
  });
});
