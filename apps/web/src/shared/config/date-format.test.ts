import { describe, expect, it } from 'vitest';

import { dateFormats } from './date-format';

const now = new Date(2026, 11, 23);

describe('dateFormats', () => {
  it('leaves this year out, as the old app does', () => {
    const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
    expect(dateFormats.day(new Date(2026, 2, 4).toISOString(), now)).toBe(format.format(new Date(2026, 2, 4)));
    expect(dateFormats.day(new Date(2025, 2, 4).toISOString(), now)).toContain('2025');
  });

  it('adds the time of day', () => {
    expect(dateFormats.dayAndTime(new Date(2026, 2, 4, 17, 5).toISOString(), now)).toContain(':05');
  });
});
