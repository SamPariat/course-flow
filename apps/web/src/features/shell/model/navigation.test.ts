import { describe, expect, it } from 'vitest';

import { Navigation } from './navigation';

const navigation = new Navigation();

function on(path: string) {
  return navigation.sections.filter((section) => navigation.isOn(section, path)).map(({ id }) => id);
}

describe('Navigation', () => {
  it('marks the section a page belongs to, and only that one', () => {
    expect(on('/dashboard')).toEqual(['dashboard']);
    expect(on('/topics/view')).toEqual(['subjects']);
    expect(on('/mock')).toEqual(['questions']);
    expect(on('/subjects-else')).toEqual([]);
  });

  it('has six tabs for phones, with Progress and Settings behind More', () => {
    expect(navigation.tabs.map(({ id }) => id)).toEqual([
      'dashboard',
      'planner',
      'classroom',
      'subjects',
      'questions',
      'more',
    ]);
    expect(navigation.isTabOn(navigation.tabs[5], '/settings')).toBe(true);
  });
});
