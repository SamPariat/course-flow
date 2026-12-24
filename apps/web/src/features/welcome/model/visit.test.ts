import { afterEach, describe, expect, it } from 'vitest';

import { Visit } from './visit';

describe('Visit', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('knows whether the site itself has been opened in this browser, as the old app wrote it', () => {
    const visit = new Visit(() => localStorage);
    expect(visit.hasBeenInside()).toBe(false);
    localStorage.setItem('courseflow_seen', '1');
    expect(visit.hasBeenInside()).toBe(true);
  });

  it('remembers that the site has been opened, and shrugs off a browser that refuses', () => {
    new Visit(() => localStorage).markInside();
    expect(localStorage.getItem('courseflow_seen')).toBe('1');
    expect(() => {
      new Visit(() => {
        throw new Error('denied');
      }).markInside();
    }).not.toThrow();
  });

  it('counts a browser that refuses storage as a first visit', () => {
    const visit = new Visit(() => {
      throw new Error('denied');
    });
    expect(visit.hasBeenInside()).toBe(false);
  });
});
