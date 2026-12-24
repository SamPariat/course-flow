import type { RestClient } from '@/shared/api/rest-client';

export interface OwnerSignIn {
  readonly code: string;
  /** The owner's new password. */
  readonly password: string;
  readonly email?: string;
  readonly displayName?: string;
  readonly timeZone?: string;
}

export class OwnerRepository {
  readonly #api: RestClient;

  public constructor(api: RestClient) {
    this.#api = api;
  }

  public async signIn(request: OwnerSignIn): Promise<void> {
    await this.#api.send('/owner/session', request);
  }
}
