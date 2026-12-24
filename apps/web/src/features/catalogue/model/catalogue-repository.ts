import { z } from '@/shared/config/zod';

import type { CatalogueFiles } from './catalogue-files';
import { Course } from './course';
import { Lecture } from './lecture';
import { Subject } from './subject';
import { Syllabus } from './syllabus';

const lectureLists = z.array(z.object({ courseId: z.string(), lectures: z.array(Lecture.schema) }));

export class CatalogueRepository {
  readonly #files: Pick<CatalogueFiles, 'read'>;

  public constructor(files: Pick<CatalogueFiles, 'read'>) {
    this.#files = files;
  }

  public courses(): readonly Course[] {
    const entries = z.array(Course.schema).parse(this.#files.read('courses'));
    const lists = lectureLists.parse(this.#files.read('lectures'));
    const subjects = this.#subjects();
    return entries
      .toSorted((a, b) => a.position - b.position)
      .map((entry) => {
        const read = lists.find(({ courseId }) => courseId === entry.id)?.lectures ?? [];
        const lectures = read.map((lecture) => new Lecture(lecture));
        return new Course(entry, this.#subject(subjects, entry.subjectKey), lectures);
      });
  }

  public course(id: string): Course | undefined {
    return this.courses().find((course) => course.id === id);
  }

  public syllabi(): readonly Syllabus[] {
    const subjects = this.#subjects();
    return z
      .array(Syllabus.schema)
      .parse(this.#files.read('syllabi'))
      .map((entry) => new Syllabus(entry, this.#subject(subjects, entry.subjectId)));
  }

  public syllabus(id: string): Syllabus | undefined {
    return this.syllabi().find((syllabus) => syllabus.id === id);
  }

  #subjects(): readonly Subject[] {
    return z
      .array(Subject.schema)
      .parse(this.#files.read('subjects'))
      .map((entry) => new Subject(entry));
  }

  #subject(subjects: readonly Subject[], id: string): Subject {
    const subject = subjects.find((candidate) => candidate.id === id);
    if (subject === undefined) throw new Error(`The catalogue has no subject ${id}`);
    return subject;
  }
}
