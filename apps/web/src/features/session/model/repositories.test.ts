import { describe, expect, it } from 'vitest';

import { ApiStandIn } from '@/shared/api/api-stand-in';

import { DeviceLinkRepository } from './device-link-repository';
import { InviteRepository } from './invite-repository';
import { OwnerRepository } from './owner-repository';
import { SessionRepository } from './session-repository';

const answering = (data?: unknown) =>
  new ApiStandIn(() => (data === undefined ? { status: 204 } : { status: 200, data }));
const call = (api: ApiStandIn) => [api.sent[0]?.method, api.sent[0]?.url, api.body()];

describe('the REST addresses of signing in', () => {
  it('asks whether somebody is signed in', async () => {
    const api = answering({ signedIn: false });
    await expect(new SessionRepository(api.rest).read()).resolves.toEqual({ signedIn: false });
    expect(call(api)).toEqual(['get', '/session', undefined]);
  });

  it.each([
    ['delete', '/session', {}, async (r: SessionRepository) => r.signOut()],
    ['delete', '/sessions', {}, async (r: SessionRepository) => r.signOutEverywhere()],
    ['delete', '/account', { password: 'p w' }, async (r: SessionRepository) => r.deleteAccount('p w')],
    [
      'post',
      '/session',
      { email: 'a@b.co', password: 'p w' },
      async (r: SessionRepository) => r.signIn('a@b.co', 'p w'),
    ],
    [
      'put',
      '/password',
      { currentPassword: 'old', newPassword: 'new' },
      async (r: SessionRepository) => r.changePassword('old', 'new'),
    ],
  ])('sends %s %s', async (method, url, body, run) => {
    const api = answering();
    await run(new SessionRepository(api.rest));
    expect(call(api)).toEqual([method, url, body]);
  });

  it('looks at an invite and accepts it', async () => {
    const look = answering({ kind: 'sign_in', displayName: null, email: null });
    await expect(new InviteRepository(look.rest).look('t')).resolves.toMatchObject({ kind: 'sign_in' });
    expect(call(look)).toEqual(['post', '/invites/look', { token: 't' }]);
    const accept = answering();
    await new InviteRepository(accept.rest).accept({ token: 't', password: 'p w' });
    expect(call(accept)).toEqual(['post', '/invites/accept', { token: 't', password: 'p w' }]);
  });

  it('makes a device link and redeems a code', async () => {
    const made = answering({ code: 'ABCD-EFGH', expiresAt: '2026-01-01T10:00:00Z', secondsLeft: 300 });
    await expect(new DeviceLinkRepository(made.rest).create()).resolves.toMatchObject({ code: 'ABCD-EFGH' });
    expect(call(made)).toEqual(['post', '/device-links', {}]);
    const redeemed = answering();
    await new DeviceLinkRepository(redeemed.rest).redeem('abcdefgh');
    expect(call(redeemed)).toEqual(['post', '/device-links/redeem', { code: 'abcdefgh' }]);
  });

  it('signs the owner in', async () => {
    const api = answering();
    await new OwnerRepository(api.rest).signIn({ code: 'setup', password: 'p w' });
    expect(call(api)).toEqual(['post', '/owner/session', { code: 'setup', password: 'p w' }]);
  });
});
