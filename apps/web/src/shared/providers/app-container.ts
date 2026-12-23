import { QueryClient } from '@tanstack/react-query';

import { ServiceStatusRepository } from '@/features/service-status/model/service-status-repository';
import { ApiError } from '@/shared/api/api-error';
import { RestClient } from '@/shared/api/rest-client';
import { siteConfig } from '@/shared/config/site-config';
import { BeaconTransport } from '@/shared/logging/beacon-transport';
import { Logger } from '@/shared/logging/logger';

const MOST_RETRIES = 3;

/** Builds every object the app shares and hands them to the view models. */
export class AppContainer {
  public readonly logger: Logger;
  public readonly queries: QueryClient;
  public readonly serviceStatus: ServiceStatusRepository;

  public constructor() {
    this.logger = new Logger(new BeaconTransport(), siteConfig.release, () => location.pathname);
    this.queries = new QueryClient({
      defaultOptions: {
        queries: {
          retry: (failures, error) => failures < MOST_RETRIES && error instanceof ApiError && error.isWorthRetrying,
        },
      },
    });
    this.serviceStatus = new ServiceStatusRepository(new RestClient(this.logger));
  }
}
