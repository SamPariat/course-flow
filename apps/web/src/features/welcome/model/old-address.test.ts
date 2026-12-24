import { describe, expect, it } from 'vitest';

import { OldAddress } from './old-address';

describe('OldAddress', () => {
  it.each([
    ['#/welcome', '/'],
    ['#/nowhere', '/nowhere'],
    ['#/subjects', '/subjects'],
    ['#/subjects/os', '/subjects/view?id=os'],
    ['#/subjects/daa/import', '/subjects/import?id=daa'],
    ['#/topics', '/topics'],
    ['#/topics/os-pdf-u3-t2', '/topics/view?id=os-pdf-u3-t2'],
    ['#/topics/os-pdf-u3-t2/edit', '/topics/edit?id=os-pdf-u3-t2'],
    ['#/questions/q1', '/questions/view?id=q1'],
    ['#/planner', '/planner'],
    ['#/planner/new', '/planner/new'],
    ['#/planner/p1', '/planner?id=p1'],
    ['#/course-planner?tab=overlap', '/course-planner?tab=overlap'],
    ['#/classroom?r=plan%3Aos_full&v=L3', '/classroom?r=plan%3Aos_full&v=L3'],
    ['#/bookmarks', '/classroom?view=bookmarks'],
    ['#/resources', '/classroom?view=playlists'],
    ['#/resources?tab=lectures', '/classroom?view=playlists'],
    ['#/resources?tab=bookmarks', '/classroom?view=bookmarks'],
    ['#/resources?tab=books&x=1', '/classroom?x=1&view=library'],
    ['#/dashboard', '/dashboard'],
    ['#/analytics', '/analytics'],
    ['#/?tour=1', '/dashboard?tour=1'],
  ])('sends %s to %s', (hash, address) => {
    expect(new OldAddress(hash).target()).toBe(address);
  });

  it.each(['', '#', '#/', '#features', '#top'])('leaves %j where it is', (hash) => {
    expect(new OldAddress(hash).target()).toBeUndefined();
  });

  it.each(['#//example.com', '#///example.com/x', String.raw`#/\example.com`, '#/%2F%2Fexample.com'])(
    'never leaves the site for %s',
    (hash) => {
      const target = new OldAddress(hash).target();
      expect(target === undefined || new URL(target, 'https://site.test').origin === 'https://site.test').toBe(true);
    },
  );
});
