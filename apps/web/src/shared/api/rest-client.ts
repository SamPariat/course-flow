import axios, { type AxiosInstance } from 'axios';

import type { z } from '@/shared/config/zod';
import type { Logger } from '@/shared/logging/logger';

import { ApiCaller } from './api-caller';
import { SessionGate } from './session-gate';

export interface RestOptions {
  readonly signal?: AbortSignal | undefined;
  /** For an address that only answers a signed-in person. */
  readonly isPrivate?: boolean;
}

type NewRequestId = () => string;

/** Calls the API's REST addresses and checks that every answer has the expected shape. */
export class RestClient {
  readonly #api: ApiCaller;

  public constructor(
    logger: Logger,
    // eslint-disable-next-line unicorn/prefer-options-parameter -- `(logger, http)` is how features outside this layer build it.
    http: AxiosInstance = axios.create({ baseURL: '/api/v1', timeout: ApiCaller.timeoutMs }),
    { newRequestId, gate = new SessionGate() }: { newRequestId?: NewRequestId; gate?: SessionGate } = {},
  ) {
    this.#api = new ApiCaller(logger, gate, http, newRequestId);
  }

  public async get<Answer>(
    path: string,
    answer: z.ZodType<Answer>,
    options?: RestOptions | AbortSignal,
  ): Promise<Answer> {
    const settings = options instanceof AbortSignal ? { signal: options } : options;
    return this.#api.call({ ...settings, method: 'get', url: path, read: (data) => answer.parse(data) });
  }

  /** A `POST` that answers with something. */
  public async post<Answer>(
    path: string,
    body: object,
    answer: z.ZodType<Answer>,
    options?: RestOptions,
  ): Promise<Answer> {
    const read = (data: unknown) => answer.parse(data);
    return this.#api.call({ ...options, method: 'post', url: path, body, isChange: true, read });
  }

  /** A `POST` that answers 204. */
  public async send(path: string, body: object, options?: RestOptions): Promise<void> {
    await this.#api.call({ ...options, method: 'post', url: path, body, isChange: true, read: () => null });
  }

  /** A `PUT` that answers 204. */
  public async put(path: string, body: object, options?: RestOptions): Promise<void> {
    await this.#api.call({ ...options, method: 'put', url: path, body, isChange: true, read: () => null });
  }

  // eslint-disable-next-line unicorn/prefer-options-parameter -- the same shape as `get`, and only one can be left out.
  public async delete(path: string, body: object = {}, options?: RestOptions): Promise<void> {
    await this.#api.call({ ...options, method: 'delete', url: path, body, isChange: true, read: () => null });
  }
}
