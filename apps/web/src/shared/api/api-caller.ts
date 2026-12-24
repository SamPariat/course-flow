import axios, { type AxiosInstance, type AxiosResponse, isAxiosError } from 'axios';

import type { Logger } from '@/shared/logging/logger';

import { ApiError } from './api-error';
import type { SessionGate } from './session-gate';

export interface ApiCall<Answer> {
  readonly method: 'delete' | 'get' | 'post' | 'put';
  readonly url: string;
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
  /** For what only a signed-in person gets. Its answer is dropped when the person changed while it was under way. */
  readonly isPrivate?: boolean;
  /** For a change: while one is under way, the same again is not sent but gets the same answer. */
  readonly isChange?: boolean;
  /** Checks a good answer. It throws when the answer is not what it should be. */
  read(data: unknown, requestId: string): Answer;
  /** What a refusal says, when the address does not answer with a `Problem`. */
  problemOf?(data: unknown, requestId: string): unknown;
}

interface Sent {
  readonly requestId: string;
  readonly answer: Promise<AxiosResponse<unknown>>;
}

/**
 * The one way out to the API, for REST and GraphQL alike. It never sends a request a second time: asking again is for
 * the query cache, which only does so for reads.
 */
export class ApiCaller {
  /** Long enough for the API to wake up: Render takes up to a minute. */
  public static readonly timeoutMs = 75_000;
  readonly #logger: Logger;
  readonly #gate: SessionGate;
  readonly #http: AxiosInstance;
  readonly #newRequestId: () => string;
  readonly #underWay = new Map<string, Sent>();

  public constructor(
    logger: Logger,
    gate: SessionGate,
    http: AxiosInstance = axios.create({ timeout: ApiCaller.timeoutMs }),
    newRequestId: () => string = () => crypto.randomUUID(),
  ) {
    this.#logger = logger;
    this.#gate = gate;
    this.#http = http;
    this.#newRequestId = newRequestId;
  }

  public async call<Answer>(call: ApiCall<Answer>): Promise<Answer> {
    const sentIn = this.#gate.generation;
    const { requestId, answer } = this.#request(call);
    let response: AxiosResponse<unknown> | undefined;
    try {
      response = await answer;
      this.#dropIfLate(call, sentIn);
      return call.read(response.data, requestId);
    } catch (error) {
      if (axios.isCancel(error)) throw error;
      this.#dropIfLate(call, sentIn);
      const refused = this.#report(this.#errorOf(call, error, requestId, response));
      if (refused.code === 'SIGNED_OUT') this.#gate.signedOut(sentIn);
      throw refused;
    }
  }

  #request(call: ApiCall<unknown>): Sent {
    if (call.isChange !== true) return this.#send(call);
    // Kept in memory only for as long as the request takes.
    const key = `${String(this.#gate.generation)} ${call.method} ${call.url} ${JSON.stringify(call.body)}`;
    const same = this.#underWay.get(key);
    if (same !== undefined) return same;
    const sent = this.#send(call);
    this.#underWay.set(key, sent);
    const forget = () => {
      this.#underWay.delete(key);
    };
    void sent.answer.then(forget).catch(forget);
    return sent;
  }

  #send(call: ApiCall<unknown>): Sent {
    const requestId = this.#newRequestId();
    const answer = this.#http.request<unknown>({
      method: call.method,
      url: call.url,
      headers: { 'X-Request-Id': requestId },
      ...(call.body !== undefined && { data: call.body }),
      ...(call.signal !== undefined && { signal: call.signal }),
    });
    return { requestId, answer };
  }

  #dropIfLate(call: ApiCall<unknown>, sentIn: number): void {
    if (call.isPrivate === true && sentIn !== this.#gate.generation) {
      throw new axios.CanceledError('the person changed while the request was under way');
    }
  }

  /** The cause is left out on purpose: axios keeps what was sent, and that can be a secret. */
  #errorOf(call: ApiCall<unknown>, cause: unknown, requestId: string, response?: AxiosResponse<unknown>): ApiError {
    if (cause instanceof ApiError) return cause;
    const refusal = response ?? (isAxiosError<unknown>(cause) ? cause.response : undefined);
    const body = refusal === undefined ? undefined : (call.problemOf?.(refusal.data, requestId) ?? refusal.data);
    const error = ApiError.from(undefined, requestId, refusal?.status, response === undefined ? body : undefined);
    error.retryAfter = this.#secondsOf(refusal?.headers['retry-after']);
    return error;
  }

  /** The API sends whole seconds. Anything else is left out. */
  #secondsOf(header: unknown): number | undefined {
    return typeof header === 'string' && /^\d{1,6}$/.test(header) ? Number(header) : undefined;
  }

  #report(error: ApiError): ApiError {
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
