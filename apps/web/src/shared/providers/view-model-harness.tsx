import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import type { ReactNode } from 'react';

import { BrowserPage } from '@/features/session/model/browser-page';
import type { TabNews } from '@/shared/api/tab-news';

import { AppContainer } from './app-container';
import { ContainerContext } from './container-context';

export interface Request {
  readonly method: string;
  readonly url: string;
  /** For GraphQL, the name of the operation. */
  readonly operation: string | undefined;
  readonly body: unknown;
}

export interface Reply {
  readonly status: number;
  readonly data?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

export type Respond = (request: Request) => Promise<Reply | 'lost'> | Reply | 'lost';

function read(config: InternalAxiosRequestConfig): Request {
  const body: unknown = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
  const operation = /"operationName":"(\w+)"/.exec(String(config.data))?.[1];
  return { method: config.method ?? '', url: config.url ?? '', operation, body };
}

interface At {
  readonly hash?: string;
  readonly search?: string;
  /** The other tabs of the same browser. */
  readonly tabs?: TabNews;
}

/** For tests: the app's real objects, with a network that answers as told and a browser that stays where it is. */
export function testApp(respond: Respond, at: At = {}) {
  const sent: Request[] = [];
  const http = axios.create({
    adapter: async (config) => {
      const request = read(config);
      sent.push(request);
      const reply = await respond(request);
      if (reply === 'lost') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
      const response = {
        data: reply.data,
        status: reply.status,
        statusText: '',
        headers: new AxiosHeaders({ ...reply.headers }),
        config,
      };
      if (reply.status < 400) return response;
      throw new AxiosError('refused', 'ERR', config, null, response);
    },
  });
  /** Where the browser was sent, in order. */
  const left: string[] = [];
  const go = (url: string | URL) => {
    left.push(String(url));
  };
  const location = {
    origin: 'https://site.test',
    hash: at.hash ?? '',
    pathname: '/page',
    search: at.search ?? '',
    assign: go,
    replace: go,
  };
  const history = { state: null, replaceState: () => (location.hash = '') };
  // The real one would reach for the network after the test has ended.
  const logs = { send: () => undefined };
  const page = new BrowserPage(() => ({ location, history }));
  const container = new AppContainer({ http, logs, page, ...(at.tabs !== undefined && { tabs: at.tabs }) });
  // Only retrying is turned off: everything else is as the app has it, or a test would not be about the app.
  const defaults = container.queries.getDefaultOptions();
  container.queries.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retry: false } });
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <ContainerContext value={container}>
        <QueryClientProvider client={container.queries}>{children}</QueryClientProvider>
      </ContainerContext>
    );
  }
  return { container, sent, left, location, Wrapper };
}

/** For tests: runs a view model over `testApp`. */
export function renderViewModel<Model>(hook: () => Model, respond: Respond, at: At = {}) {
  const { Wrapper, ...app } = testApp(respond, at);
  return { ...renderHook(hook, { wrapper: Wrapper }), ...app };
}
