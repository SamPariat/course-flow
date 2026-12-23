import type { RestClient } from '@/shared/api/rest-client';

import { ServiceStatus } from './service-status';

export class ServiceStatusRepository {
  readonly #api: RestClient;

  public constructor(api: RestClient) {
    this.#api = api;
  }

  public async read(signal?: AbortSignal): Promise<ServiceStatus> {
    return new ServiceStatus(await this.#api.get('/status', ServiceStatus.schema, signal));
  }
}
