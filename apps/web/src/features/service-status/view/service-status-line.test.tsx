import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import axios, { AxiosHeaders } from 'axios';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RestClient } from '@/shared/api/rest-client';
import { AppContainer } from '@/shared/providers/app-container';
import { ContainerContext } from '@/shared/providers/container-context';

import { messages } from '../../../../messages/en';
import { ServiceStatusRepository } from '../model/service-status-repository';

import { ServiceStatusLine } from './service-status-line';

function show(answer: () => unknown) {
  const container = new AppContainer();
  const http = axios.create({
    adapter: async (config) => ({ status: 200, statusText: '', headers: new AxiosHeaders(), config, data: answer() }),
  });
  const serviceStatus = new ServiceStatusRepository(new RestClient(container.logger, http));
  container.queries.setDefaultOptions({ queries: { retry: false } });
  render(
    <ContainerContext value={Object.assign(container, { serviceStatus })}>
      <QueryClientProvider client={container.queries}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <ServiceStatusLine />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </ContainerContext>,
  );
}

describe('ServiceStatusLine', () => {
  afterEach(cleanup);

  it('waits, then says the API answered', async () => {
    show(() => ({ status: 'ok', release: 'abc1234' }));
    expect(screen.getByRole('status').textContent).toBe('Loading your data…');
    expect(await screen.findByText('Connected.')).toBeTruthy();
  });

  it('says so when the API cannot be reached, and reports it', async () => {
    const sendBeacon = vi.spyOn(navigator, 'sendBeacon').mockReturnValue(true);
    show(() => {
      throw new Error('offline');
    });
    expect(await screen.findByText('CourseFlow cannot be reached right now.')).toBeTruthy();
    await vi.waitFor(
      () => {
        expect(sendBeacon).toHaveBeenCalledWith('/api/v1/client-logs', expect.any(Blob));
      },
      { timeout: 3000 },
    );
  });
});
