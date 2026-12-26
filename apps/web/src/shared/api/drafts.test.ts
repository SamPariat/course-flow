import { describe, expect, it } from 'vitest';

import { Drafts } from './drafts';

describe('Drafts', () => {
  it('gives back what was kept, and of several the one kept last', () => {
    const drafts = new Drafts<string>();
    expect(drafts.isEmpty).toBe(true);
    drafts.keep('a 1', 'one');
    drafts.keep('a 2', 'two');
    drafts.keep('b 1', 'other');
    drafts.keep('a 1', 'one more');
    expect(drafts.read('a 2')).toBe('two');
    expect(drafts.latest('a ')).toBe('one more');
    expect(drafts.latest('c ')).toBeUndefined();
    drafts.drop('a 1');
    expect(drafts.latest('a ')).toBe('two');
    drafts.clear();
    expect(drafts.isEmpty).toBe(true);
  });
});
