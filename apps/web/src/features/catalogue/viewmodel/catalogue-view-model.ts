import path from 'node:path';

import { numberFormats } from '@/shared/config/number-format';

import { CatalogueAddress } from '../model/catalogue-address';
import { CatalogueFiles } from '../model/catalogue-files';
import { CatalogueRepository } from '../model/catalogue-repository';
import type { Course } from '../model/course';
import type { Syllabus } from '../model/syllabus';

interface CourseSummary {
  readonly id: string;
  readonly name: string;
  readonly href: `/courses/${string}`;
  readonly source: string;
  readonly subjectName: string;
  readonly lectureCount: number;
  readonly hours: number;
  readonly books: string | undefined;
  /** Where the course is published. */
  readonly url: string | undefined;
}

export interface CourseDetail extends CourseSummary {
  readonly syllabusHref: `/syllabus/${string}` | undefined;
  readonly lectures: readonly {
    readonly id: string;
    readonly number: number;
    readonly title: string;
    readonly section: string;
    readonly length: string;
    readonly youtubeUrl: string | undefined;
  }[];
}

/** Named after its subject everywhere the public sees it: the catalogue's own labels are the owner's notes. */
interface SyllabusSummary {
  /** The id of the subject, which is also the address. */
  readonly id: string;
  readonly href: `/syllabus/${string}`;
  readonly subjectName: string;
  readonly unitCount: number;
  readonly topicCount: number;
}

interface SyllabusDetail extends SyllabusSummary {
  readonly units: readonly {
    readonly id: string;
    readonly heading: string;
    /** What stands over the heading, such as "Unit 1", where the unit also has a title. */
    readonly label: string | undefined;
    readonly topics: readonly (Syllabus['units'][number]['topics'][number] & { readonly group?: string | undefined })[];
  }[];
  readonly readings: readonly string[];
  readonly courses: readonly CourseSummary[];
}

/**
 * The catalogue for the pages built from it. They are drawn once, while the site is built in `apps/web`, so this is only
 * ever used on the server and nothing of it is sent to the browser.
 */
class CatalogueViewModel {
  public readonly address = new CatalogueAddress();
  readonly #repository = new CatalogueRepository(
    new CatalogueFiles(path.join(process.cwd(), '..', '..', 'data', 'catalog')),
  );

  public courses(): readonly CourseSummary[] {
    return this.#repository.courses().map((course) => this.#summary(course));
  }

  public course(id: string): CourseDetail | undefined {
    const course = this.#repository.course(id);
    if (course === undefined) return undefined;
    const syllabus = this.#ofSubject(course.subject.id);
    return {
      ...this.#summary(course),
      syllabusHref: syllabus === undefined ? undefined : this.address.syllabus(syllabus.subject.id),
      lectures: course.lectures.map((lecture, index) => ({
        id: lecture.id,
        number: index + 1,
        title: lecture.title,
        section: lecture.section,
        length: numberFormats.clock(lecture.seconds),
        youtubeUrl: lecture.youtubeUrl,
      })),
    };
  }

  public syllabi(): readonly SyllabusSummary[] {
    return this.#repository.syllabi().map((syllabus) => this.#syllabusSummary(syllabus));
  }

  public syllabus(id: string): SyllabusDetail | undefined {
    const syllabus = this.#ofSubject(id);
    if (syllabus === undefined) return undefined;
    const courses = this.#repository.courses().filter(({ subject }) => subject.id === syllabus.subject.id);
    return {
      ...this.#syllabusSummary(syllabus),
      units: syllabus.units.map((unit) => this.#unit(unit)),
      readings: syllabus.readings,
      courses: courses.map((course) => this.#summary(course)),
    };
  }

  #ofSubject(subjectId: string): Syllabus | undefined {
    return this.#repository.syllabi().find(({ subject }) => subject.id === subjectId);
  }

  #summary(course: Course): CourseSummary {
    return {
      id: course.id,
      name: course.name,
      href: this.address.course(course.id),
      source: course.source,
      subjectName: course.subject.name,
      lectureCount: course.lectureCount,
      hours: numberFormats.wholeHours(course.hours),
      books: course.books,
      url: course.url,
    };
  }

  #unit({ id, label, title, topics }: Syllabus['units'][number]): SyllabusDetail['units'][number] {
    return {
      id,
      heading: title === '' ? label : title,
      label: title === '' ? undefined : label,
      topics: topics.map((topic, index) => ({
        ...topic,
        group: topic.group === topics[index - 1]?.group ? undefined : topic.group,
      })),
    };
  }

  #syllabusSummary(syllabus: Syllabus): SyllabusSummary {
    return {
      id: syllabus.subject.id,
      href: this.address.syllabus(syllabus.subject.id),
      subjectName: syllabus.subject.name,
      unitCount: syllabus.units.length,
      topicCount: syllabus.topicCount,
    };
  }
}

export const catalogueViewModel = new CatalogueViewModel();
