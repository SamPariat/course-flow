import { describe, expect, it } from 'vitest';

import { CrawlerRules } from './crawler-rules';

describe('CrawlerRules', () => {
  const [rule] = new CrawlerRules().rules();

  it('welcomes search and AI crawlers by name, under the same rules as everyone', () => {
    expect(rule?.userAgent).toEqual(expect.arrayContaining(['*', 'GPTBot', 'ClaudeBot', 'PerplexityBot']));
    expect(rule?.allow).toBe('/');
  });

  it('keeps them out of the API and the private pages, but not out of the catalogue', () => {
    expect(rule?.disallow).toEqual(expect.arrayContaining(['/api/', '/admin', '/settings', '/join', '/device']));
    // /sign-in is let in too, so that a crawler can read that it is not to be listed.
    for (const path of ['/courses', '/courses/os_full', '/syllabus/os', '/markdown/courses.md', '/sign-in']) {
      expect(rule?.disallow.some((start) => path.startsWith(start))).toBe(false);
    }
  });
});
