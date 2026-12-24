import type { RestClient } from '@/shared/api/rest-client';
import type { SessionState } from '@/shared/api/session-cache';
import { z } from '@/shared/config/zod';

export class SessionRepository {
  public static readonly schema = z.object({ signedIn: z.boolean() });
  readonly #api: RestClient;

  public constructor(api: RestClient) {
    this.#api = api;
  }

  public async read(signal?: AbortSignal): Promise<SessionState> {
    return this.#api.get('/session', SessionRepository.schema, { signal });
  }

  public async signIn(email: string, password: string): Promise<void> {
    await this.#api.send('/session', { email, password });
  }

  /** The API ends every other way in, and keeps this session. */
  public async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.#api.put('/password', { currentPassword, newPassword }, { isPrivate: true });
  }

  public async signOut(): Promise<void> {
    await this.#api.delete('/session');
  }

  public async signOutEverywhere(): Promise<void> {
    await this.#api.delete('/sessions');
  }

  public async deleteAccount(password: string): Promise<void> {
    await this.#api.delete('/account', { password });
  }
}
