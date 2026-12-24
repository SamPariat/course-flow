import { describe, expect, it } from 'vitest';

import { catalogueViewModel } from './catalogue-view-model';

describe('catalogueViewModel.syllabus', () => {
  it('gives every unit a heading, using its label where the syllabus has no title for it', () => {
    const units = catalogueViewModel.syllabi().flatMap(({ id }) => catalogueViewModel.syllabus(id)?.units ?? []);
    expect(units.filter(({ heading }) => heading === '')).toEqual([]);
    expect(catalogueViewModel.syllabus('os')?.units[0]).toMatchObject({ heading: 'Unit I', label: undefined });
    expect(catalogueViewModel.syllabus('se')?.units[0]).toMatchObject({
      heading: 'Introduction',
      label: 'Unit 1',
    });
  });

  it('names a group of topics once, above its first topic', () => {
    const topics = catalogueViewModel.syllabus('os')?.units[0]?.topics ?? [];
    const named = topics.flatMap(({ group }) => group ?? []);
    expect(named.length).toBeGreaterThan(0);
    expect(named).toEqual([...new Set(named)]);
    expect(topics[0]?.group).toBeDefined();
  });
});

describe('the public name and address of a syllabus', () => {
  it('come from its subject: the catalogue labels are private notes', () => {
    const syllabi = catalogueViewModel.syllabi();
    expect(syllabi.map(({ id, href }) => [id, href])).toContainEqual(['se', '/syllabus/se']);
    expect(JSON.stringify(syllabi)).not.toMatch(/as your SE plan|-img|-chat|-pdf|-plan/u);
    expect(catalogueViewModel.course('os_full')?.syllabusHref).toBe('/syllabus/os');
  });
});
