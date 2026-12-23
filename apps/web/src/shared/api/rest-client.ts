import axios, { type AxiosInstance, isAxiosError } from 'axios';
import type { z } from 'zod';

import type { Logger } from '@/shared/logging/logger';

import { ApiError } from './api-error';

/** Long enough for the API to wake up: Render takes up to a minute. */
const TIMEOUT_MS = 75_000;

/** Calls the API's REST addresses and checks that every answer has the expected shape. */
export class RestClient {
  readonly #http: AxiosInstance;
  readonly #logger: Logger;
  readonly #newRequestId: () => string;

  public constructor(
    logger: Logger,
    http: AxiosInstance = axios.create({ baseURL: '/api/v1', timeout: TIMEOUT_MS }),
    newRequestId: () => string = () => crypto.randomUUID(),
  ) {
    this.#logger = logger;
    this.#http = http;
    this.#newRequestId = newRequestId;
  }

  public async get<Answer>(path: string, answer: z.ZodType<Answer>, signal?: AbortSignal): Promise<Answer> {
    const requestId = this.#newRequestId();
    try {
      const response = await this.#http.get<unknown>(path, {
        headers: { 'X-Request-Id': requestId },
        ...(signal !== undefined && { signal }),
      });
      return answer.parse(response.data);
    } catch (error) {
      if (axios.isCancel(error)) throw error;
      throw this.#report(error, requestId);
    }
  }

  #report(cause: unknown, requestId: string): ApiError {
    const response = isAxiosError<unknown>(cause) ? cause.response : undefined;
    const error = ApiError.from(cause, requestId, response?.status, response?.data);
    this.#logger.log({
      level: error.isWorthRetrying ? 'warn' : 'error',
      event: 'request_failed',
      requestId: error.requestId,
      errorCode: error.code,
      ...(error.status !== undefined && { status: error.status }),
    });
    return error;
  }
}
