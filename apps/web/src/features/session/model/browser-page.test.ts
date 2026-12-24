import { describe, expect, it, vi } from 'vitest';

import { BrowserPage } from './browser-page';

function setUp(hash: string, pathname = '/join', search = '') {
  const location = { origin: 'https://site.test', hash, pathname, search, assign: vi.fn(), replace: vi.fn() };
  const history = {
    state: { kept: true },
    replaceState: vi.fn(() => {
      location.hash = '';
    }),
  };
  return { location, history, page: new BrowserPage(() => ({ location, history })) };
}

describe('BrowserPage', () => {
  it('reads the secret once and takes it out of the address bar', () => {
    const { history, page } = setUp('#very-secret', '/join', '?a=1');
    const first = page.takeSecret();
    expect(first?.value).toBe('very-secret');
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith({ kept: true }, '', '/join?a=1');
    expect(page.takeSecret()).toBe(first);
  });

  it('forgets the secret of one page on another, and gives a new link a new number', () => {
    const { location, page } = setUp('#one');
    const one = page.takeSecret();
    location.pathname = '/device';
    expect(page.takeSecret()).toBeUndefined();
    location.hash = '#two';
    expect(page.takeSecret()?.id).not.toBe(one?.id);
  });

  it.each([
    ['/settings', '/settings'],
    ['/topics/view?id=1#a', '/topics/view?id=1#a'],
    ['/a/../settings', '/settings'],
  ])('follows the path %s of this site', (next, expected) => {
    expect(setUp('', '/sign-in', `?next=${encodeURIComponent(next)}`).page.nextPath()).toBe(expected);
  });

  it.each([
    '//evil.test',
    '/\\evil.test',
    '\\/evil.test',
    '/\t/evil.test',
    '/\n/evil.test',
    '/.//evil.test',
    '/a/..//evil.test',
    'https://evil.test/',
    'https://site.test/settings',
    'javascript:alert(1)',
    'settings',
    '',
    '/sign-in?next=/settings',
  ])('goes to the dashboard instead of following %j', (next) => {
    expect(setUp('', '/sign-in', `?next=${encodeURIComponent(next)}`).page.nextPath()).toBe('/dashboard');
  });

  it('goes on without leaving this page in the history', () => {
    const { location, page } = setUp('', '/sign-in');
    page.goTo('/dashboard');
    expect(location.replace).toHaveBeenCalledExactlyOnceWith('/dashboard');
    expect(location.assign).not.toHaveBeenCalled();
  });
});
