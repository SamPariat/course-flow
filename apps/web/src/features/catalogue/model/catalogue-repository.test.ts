import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { CatalogueFiles } from './catalogue-files';
import { CatalogueRepository } from './catalogue-repository';

const folder = path.resolve(process.cwd(), '../../data/catalog');
const repository = new CatalogueRepository(new CatalogueFiles(folder));

describe('CatalogueRepository', () => {
  it('reads the eleven courses in their order', () => {
    const courses = repository.courses();
    expect(courses).toHaveLength(11);
    expect(courses[0]).toMatchObject({ id: 'se_nptel', lectureCount: 60, subject: { short: 'SE' } });
    expect(courses.map((course) => course.position)).toEqual(courses.map((_, index) => index + 1));
  });

  it('gives a course its lectures, and none where the catalogue has none', () => {
    expect(repository.course('se_nptel')?.lectures).toHaveLength(60);
    expect(repository.course('se_nptel')?.lectures[0]).toMatchObject({ section: 'Week 1', seconds: 1681 });
    expect(repository.course('os_yt')?.lectures).toEqual([]);
    expect(repository.course('nowhere')).toBeUndefined();
  });

  it('gives a syllabus its subject, units and topics', () => {
    const syllabus = repository.syllabus('se-plan');
    expect(syllabus?.subject.name).toBe('Software Engineering');
    expect(syllabus?.units[0]?.topics[0]?.subtopics.length).toBeGreaterThan(0);
    expect(repository.syllabi()).toHaveLength(5);
    expect(repository.syllabus('nowhere')).toBeUndefined();
  });

  it('refuses a file that is not what it expects', () => {
    const broken = new CatalogueRepository({ read: () => [{ id: 1 }] });
    expect(() => broken.courses()).toThrow();
  });
});
