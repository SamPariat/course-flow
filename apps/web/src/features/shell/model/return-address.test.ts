// cspell:ignore Fadmin Fpeople
import { describe, expect, it } from 'vitest';

import { ReturnAddress } from './return-address';

describe('ReturnAddress', () => {
  it('sends to sign-in with the page to come back to', () => {
    expect(new ReturnAddress().signIn('/admin/people', '?q=1')).toBe('/sign-in?next=%2Fadmin%2Fpeople%3Fq%3D1');
  });

  it.each(['//elsewhere.test/a', '/\\elsewhere.test', 'https://elsewhere.test', 'admin', '/a\tb'])(
    'never carries %j, which is not a path of this site',
    (path) => {
      expect(new ReturnAddress().isOwnPath(path)).toBe(false);
      expect(new ReturnAddress().signIn(path, '')).toBe('/sign-in');
    },
  );
});
