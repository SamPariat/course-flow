import type { Page } from '@playwright/test';

import { ACCOUNT_SERVICE } from './places.ts';

const EMAIL = 'ana.rao@example.com';
/** Far enough ahead that neither app ever tries to renew it. */
const EXPIRES_AT = 4_102_444_800;

/** The one person both apps believe in, so that the screens of somebody signed in can be compared. */
export class Accounts {
  readonly #page: Page;

  public constructor(page: Page) {
    this.#page = page;
  }

  /** The new site asks its API who is there. */
  public async answerSite(isSignedIn: boolean): Promise<void> {
    await this.#page.route('**/api/v1/session', async (route) => route.fulfill({ json: { signedIn: isSignedIn } }));
    await this.#page.route('**/api/graphql', async (route) =>
      route.fulfill({
        json: {
          data: {
            viewer: {
              id: 'viewer-1',
              displayName: 'Ana Rao',
              email: EMAIL,
              role: 'STUDENT',
              timeZone: 'Asia/Kolkata',
              dayEndsHour: 4,
              features: [],
              can: {
                openAdmin: false,
                managePeople: false,
                manageFlags: false,
                manageCourses: false,
                createCourses: false,
              },
            },
          },
        },
      }),
    );
  }

  /** The old app keeps its session in the browser and reads an account that holds nothing yet. */
  public async signInToOldApp(): Promise<void> {
    await this.#page.addInitScript(
      ({ email, expiresAt }) => {
        const user = { id: 'viewer-1', email, aud: 'authenticated', role: 'authenticated' };
        localStorage.setItem(
          'semester-garden-auth',
          JSON.stringify({
            access_token: 'made-up',
            refresh_token: 'made-up',
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: expiresAt,
            user: { ...user, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
          }),
        );
      },
      { email: EMAIL, expiresAt: EXPIRES_AT },
    );
    // Added after the camera's own block of the outside world, so it is asked first.
    await this.#page.route(
      ({ hostname }) => hostname === ACCOUNT_SERVICE,
      async (route) => route.fulfill({ json: [] }),
    );
  }
}
