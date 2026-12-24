import type { RestClient } from '@/shared/api/rest-client';
import { z } from '@/shared/config/zod';

export interface Acceptance {
  readonly token: string;
  readonly password: string;
  /** For a class link only. */
  readonly email?: string;
  /** For a class link and a personal invite. A sign-in link is for somebody who has a name. */
  readonly displayName?: string;
  readonly timeZone?: string;
}

export class InviteRepository {
  public static readonly schema = z.object({
    kind: z.enum(['personal', 'class', 'sign_in']),
    displayName: z.string().nullable(),
    email: z.string().nullable(),
  });

  readonly #api: RestClient;

  public constructor(api: RestClient) {
    this.#api = api;
  }

  public async look(token: string): Promise<z.infer<typeof InviteRepository.schema>> {
    return this.#api.post('/invites/look', { token }, InviteRepository.schema);
  }

  public async accept(acceptance: Acceptance): Promise<void> {
    await this.#api.send('/invites/accept', acceptance);
  }
}
