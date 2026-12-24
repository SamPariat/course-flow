import { describe, expect, it } from 'vitest';

import { numberFormats } from './number-format';

describe('NumberFormats', () => {
  it.each([
    [59, '0:59'],
    [1681, '28:01'],
    [7066, '1:57:46'],
  ])('writes %i seconds as %s, like the old app', (seconds, text) => {
    expect(numberFormats.clock(seconds)).toBe(text);
  });

  it('rounds hours of ten and more to whole hours', () => {
    expect(numberFormats.wholeHours(28.17)).toBe(28);
  });
});
