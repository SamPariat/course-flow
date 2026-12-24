import type { RestClient } from '@/shared/api/rest-client';
import { z } from '@/shared/config/zod';

export class DeviceLinkRepository {
  public static readonly schema = z.object({ code: z.string(), secondsLeft: z.int().min(0) });
  readonly #api: RestClient;

  public constructor(api: RestClient) {
    this.#api = api;
  }

  public async create(): Promise<z.infer<typeof DeviceLinkRepository.schema>> {
    return this.#api.post('/device-links', {}, DeviceLinkRepository.schema, { isPrivate: true });
  }

  public async redeem(code: string): Promise<void> {
    await this.#api.send('/device-links/redeem', { code });
  }
}
