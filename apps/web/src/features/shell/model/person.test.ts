import { describe, expect, it } from 'vitest';

import { Person } from './person';

describe('Person', () => {
  it.each([
    ['ana.rao@example.com', 'AR', 'ana.rao'],
    ['sam@example.com', 'SA', 'sam'],
    ['x@example.com', 'X', 'x'],
  ])('takes two letters and a short name from %s, as the old app does', (email, initials, name) => {
    const person = new Person(email);
    expect([person.initials, person.shortName]).toEqual([initials, name]);
  });
});
