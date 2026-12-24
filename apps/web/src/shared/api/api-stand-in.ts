import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';

import type { LogEntry } from '@/shared/logging/log-entry';
import { Logger } from '@/shared/logging/logger';

import { ApiCaller } from './api-caller';
import { RestClient } from './rest-client';
import { SessionGate } from './session-gate';

interface Answer {
  readonly status: number;
  readonly data?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

/** `'lost'` stands for a network that dropped: nothing says whether the request arrived. */
type Respond = (config: InternalAxiosRequestConfig) => Answer | 'lost' | Promise<Answer | 'lost'>;

/** For tests: the real clients over a network that answers as told, keeping what was sent and logged. */
export class ApiStandIn {
  public readonly sent: InternalAxiosRequestConfig[] = [];
  public readonly gate = new SessionGate();
  public readonly caller: ApiCaller;
  public readonly rest: RestClient;
  readonly #entries: LogEntry[] = [];
  readonly #logger: Logger;

  public constructor(respond: Respond) {
    this.#logger = new Logger(
      {
        send: (_release, entries) => {
          this.#entries.push(...entries);
        },
      },
      'web1',
      () => '/',
    );
    const http = axios.create({
      adapter: async (config) => {
        this.sent.push(config);
        const answer = await respond(config);
        // As the browser does when the page gives a request up while it waits.
        if (config.signal?.aborted === true) throw new axios.CanceledError('aborted');
        if (answer === 'lost') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
        const response = {
          data: answer.data,
          status: answer.status,
          statusText: '',
          headers: new AxiosHeaders({ ...answer.headers }),
          config,
        };
        if (answer.status < 400) return response;
        throw new AxiosError('refused', 'ERR', config, null, response);
      },
    });
    this.caller = new ApiCaller(this.#logger, this.gate, http, () => 'request-1');
    this.rest = new RestClient(this.#logger, http, { newRequestId: () => 'request-1', gate: this.gate });
  }

  /** The body of one request, as it went over the wire. */
  public body(index = 0): unknown {
    const data: unknown = this.sent[index]?.data;
    return typeof data === 'string' ? JSON.parse(data) : data;
  }

  public logged(): readonly LogEntry[] {
    this.#logger.flush();
    return this.#entries;
  }
}
