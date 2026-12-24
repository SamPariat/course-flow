import { describe, expect, it } from 'vitest';

import { StructuredData } from './structured-data';

const data = new StructuredData(new URL('https://site.test'));

describe('StructuredData', () => {
  it('describes the site with nothing invented', () => {
    expect(data.website('CourseFlow', 'Plan')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'CourseFlow',
      description: 'Plan',
      url: 'https://site.test/',
    });
  });

  it('numbers a list and a breadcrumb from one, with full addresses', () => {
    const items = [
      { name: 'Home', path: '/' },
      { name: 'Courses', path: '/courses' },
    ];
    for (const made of [data.itemList(items), data.breadcrumbs(items)]) {
      expect(made['itemListElement']).toMatchObject([{ position: 1 }, { position: 2 }]);
      expect(JSON.stringify(made)).toContain('https://site.test/courses');
    }
  });

  it('describes a course without ratings, prices or a provider of its own', () => {
    const course = data.course({ name: 'OS', description: 'Lectures', path: '/courses/os', basedOn: undefined });
    expect(Object.keys(course).toSorted((a, b) => a.localeCompare(b))).toEqual([
      '@context',
      '@type',
      'description',
      'name',
      'url',
    ]);
  });

  it('cannot close the script element it is written into', () => {
    expect(StructuredData.serialise({ name: '</script><script>' })).not.toContain('<');
  });
});
