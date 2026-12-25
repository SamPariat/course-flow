import { z } from 'zod';

import type { LegacyApp, LegacyExports } from './legacy-app.ts';

const syllabusSource = z.object({ docId: z.string().optional(), text: z.string() });

const syllabusSchema = z.object({
  id: z.string(),
  subjectId: z.string(),
  label: z.string(),
  fileName: z.string().optional(),
  receivedOn: z.string(),
  format: z.enum(['pdf', 'image', 'text']),
  meta: z.object({ code: z.string().optional() }).optional(),
  method: z.string(),
  rawText: z.string(),
  units: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      title: z.string(),
      hours: z.string().optional(),
      source: syllabusSource.optional(),
      topics: z.array(
        z.object({
          id: z.string(),
          number: z.string().optional(),
          title: z.string(),
          group: z.string().optional(),
          source: syllabusSource.optional(),
          flags: z.array(z.string()).optional(),
          subtopics: z.array(z.object({ id: z.string(), title: z.string(), flags: z.array(z.string()).optional() })),
        }),
      ),
    }),
  ),
  readings: z.array(z.string()),
});

/** Loose, because the old functions look at flags on the course (isAbdulBari) that are not part of the catalogue. */
const plannerCourseSchema = z.looseObject({
  id: z.string(),
  active: z.boolean(),
  name: z.string(),
  source: z.string(),
  color: z.string(),
  lecs: z.number().int().positive(),
  hrs: z.number().positive(),
  url: z.url(),
  secondaryUrl: z.url().optional(),
});
type PlannerCourse = z.infer<typeof plannerCourseSchema>;

const lectureSchema = z.object({
  id: z.string(),
  title: z.string(),
  sec: z.number().nonnegative(),
  approx: z.boolean().optional(),
  section: z.string(),
  paid: z.boolean(),
  from: z.number(),
  to: z.number(),
  url: z.string(),
  yt: z.string().optional(),
  list: z.string().optional(),
  index: z.number().int().optional(),
  blocked: z.enum(['embed', 'gone', 'region']).optional(),
});

/** Titles, exact minutes, video ids and labels, one entry per lecture. The planner divides days with these minutes. */
const lectureDataSchema = z.record(
  z.string(),
  z.object({
    t: z.array(z.string()),
    m: z.array(z.number()),
    u: z.array(z.string()).optional(),
    g: z.array(z.string()).optional(),
  }),
);

const homeworkSchema = z.object({
  id: z.string(),
  startLec: z.number(),
  endLec: z.number(),
  due: z.number().optional(),
  ranges: z.array(z.tuple([z.number(), z.number()])).optional(),
  bookOnly: z.boolean().optional(),
  unit: z.string().optional(),
  title: z.string().optional(),
  topics: z.string().optional(),
  mainRead: z.string().optional(),
  mainExamples: z.string().optional(),
  mainProblems: z.string().optional(),
  optRead: z.string().optional(),
  optExamples: z.string().optional(),
  optProblems: z.string().optional(),
  note: z.string().optional(),
});

const homeworkMapSchema = z.record(
  z.string(),
  z.object({ label: z.string(), list: z.array(homeworkSchema), maxLecs: z.number().int().positive() }),
);

const pageBox = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const bookQuestionRow = z
  .tuple([
    z.string(),
    z.string(),
    z.string(),
    z.string(),
    z.number().int().positive().nullable(),
    z.number().int().min(0).max(5),
    z.number().int().min(0).max(1),
    pageBox.nullable(),
  ])
  .rest(z.string());

const bookSchema = z.object({
  key: z.string(),
  short: z.string(),
  title: z.string(),
  file: z.string(),
  pages: z.number().int().positive(),
  ord: z.array(z.number().int()),
  chapters: z.record(z.string(), z.string()),
  sections: z.record(z.string(), z.string()),
  questions: z.array(bookQuestionRow),
});

const bookCatalogSchema = z.object({
  subjects: z.array(z.object({ subjectId: z.string(), docId: z.string(), books: z.array(bookSchema) })),
});

const subjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  short: z.string(),
  slot: z.number(),
  order: z.number(),
});

/** One JSON document in data/catalog. */
export interface CatalogFile {
  readonly name: string;
  readonly content: unknown;
}

export interface CatalogCounts {
  readonly subjects: number;
  readonly courses: number;
  readonly lectures: number;
  readonly homeworkUnits: number;
  readonly syllabi: number;
  readonly syllabusTopics: number;
  readonly books: number;
  readonly bookQuestions: number;
}

/** Turns the old app's built-in content into plain JSON, in the shape of the new database's catalogue tables. */
export class CatalogExporter {
  readonly #legacy: LegacyExports;
  readonly #app: LegacyApp;

  public constructor(app: LegacyApp, legacy: LegacyExports) {
    this.#app = app;
    this.#legacy = legacy;
  }

  public async export(): Promise<{ files: readonly CatalogFile[]; counts: CatalogCounts }> {
    const subjects = z.array(subjectSchema).parse(this.#legacy.BUILTIN_SUBJECTS);
    const courses = this.#courses();
    const lectures = this.#lectures();
    const homework = this.#homework();
    const syllabi = z.array(syllabusSchema).parse(this.#legacy.RECEIVED_SYLLABI);
    const books = await this.#books();

    return {
      files: [
        { name: 'subjects.json', content: subjects },
        { name: 'courses.json', content: courses },
        { name: 'lectures.json', content: lectures },
        { name: 'abdul-bari.json', content: this.#abdulBari() },
        { name: 'homework.json', content: homework },
        { name: 'syllabi.json', content: syllabi },
        { name: 'books.json', content: books },
        { name: 'software-engineering-book.json', content: await this.#app.readJson('src/data/seBook.json') },
        { name: 'playlists.json', content: this.#legacy.LECTURE_PLAYLISTS },
        { name: 'library.json', content: this.#legacy.LIBRARY },
        {
          name: 'planner-options.json',
          content: { presets: this.#legacy.ENG_PRESETS, flex: this.#legacy.FLEX_OPTIONS, speeds: this.#legacy.SPEEDS },
        },
      ],
      counts: {
        subjects: subjects.length,
        courses: courses.length,
        lectures: lectures.reduce((sum, course) => sum + course.lectures.length, 0),
        homeworkUnits: homework.reduce((sum, course) => sum + course.units.length, 0),
        syllabi: syllabi.length,
        syllabusTopics: syllabi
          .flatMap((syllabus) => syllabus.units)
          .reduce((sum, unit) => sum + unit.topics.length, 0),
        books: books.length,
        bookQuestions: books.reduce((sum, book) => sum + book.questions.length, 0),
      },
    };
  }

  #plannerCourses(): PlannerCourse[] {
    return z.array(plannerCourseSchema).parse(this.#legacy.ENG_DEFAULT);
  }

  #courses() {
    const homework = homeworkMapSchema.parse(this.#legacy.SUBJECT_ASSIGNMENT_MAP);
    return this.#plannerCourses().map((course, index) => {
      const list = homework[course.id];
      return {
        id: course.id,
        position: index + 1,
        subjectKey: z.string().parse(this.#legacy.subjectOfCourse(course.id)),
        name: course.name,
        source: course.source,
        teacher: z.string().parse(this.#legacy.teacherOf(course.id)),
        url: course.url,
        secondaryUrl: course.secondaryUrl ?? null,
        colour: course.color,
        lectures: course.lecs,
        hours: course.hrs,
        chosenByDefault: course.active,
        homework:
          list === undefined || z.boolean().parse(this.#legacy.homeworkIsOff(course))
            ? null
            : { books: list.label, lastLecture: list.maxLecs },
      };
    });
  }

  #lectures() {
    const toggles = { skipBasics: false, includeOverlap: false, skipBonus: false };
    const data = lectureDataSchema.parse(this.#legacy.ENG_LEC_DATA);
    const courses = [];
    for (const course of this.#plannerCourses()) {
      const list = z.array(lectureSchema).nullable().parse(this.#legacy.lecturesFor(course, toggles));
      if (list === null) continue;
      const own = data[course.id];
      courses.push({
        courseId: course.id,
        lectures: list.map((lecture, index) => ({
          id: `${course.id}:${lecture.id}`,
          position: index + 1,
          title: lecture.title,
          rawTitle: own?.t[index] ?? null,
          label: own?.g?.[index] ?? null,
          section: lecture.section,
          seconds: Math.round(lecture.sec),
          exactMinutes: own?.m[index] ?? null,
          fromHour: lecture.from,
          toHour: lecture.to,
          lengthIsGuess: lecture.approx ?? false,
          paid: lecture.paid,
          url: lecture.url,
          youtubeId: lecture.yt ?? null,
          playlistId: lecture.list ?? null,
          playlistIndex: lecture.index ?? null,
          blocked: lecture.blocked ?? null,
          syllabusUnit: z.number().int().optional().parse(this.#legacy.daaUnitOf(lecture.id)) ?? null,
        })),
      });
    }
    return courses;
  }

  /** Abdul Bari's course in full: the planner can leave out its basics, or add sections the default plan skips. */
  #abdulBari() {
    const udemy = z
      .array(z.tuple([z.string(), z.array(z.tuple([z.string(), z.number()]).rest(z.union([z.string(), z.number()])))]))
      .parse(this.#legacy.AB_UDEMY);
    const youtube = z
      .array(z.tuple([z.string(), z.array(z.tuple([z.string(), z.number()]))]))
      .parse(this.#legacy.AB_YT_UNITS);
    return {
      udemy: udemy.map(([section, lectures], index) => ({
        section: index + 1,
        name: section,
        lectures: lectures.map(([title, seconds, id], place) => ({
          id: `U${String(index + 1)}-${String(id ?? place + 1)}`,
          title,
          seconds,
        })),
      })),
      youtube: youtube.map(([unit, videos]) => ({
        unit,
        videos: videos.map(([title, minutes]) => ({ title, minutes })),
      })),
    };
  }

  #homework() {
    const map = homeworkMapSchema.parse(this.#legacy.SUBJECT_ASSIGNMENT_MAP);
    const known = new Set(this.#plannerCourses().map((course) => course.id));
    return Object.entries(map)
      .filter(([courseId]) => known.has(courseId))
      .map(([courseId, { list }]) => ({
        courseId,
        units: list.map((unit, index) => ({
          id: `${courseId}:${unit.id}`,
          position: index + 1,
          unit: unit.unit ?? null,
          title: unit.title ?? null,
          topics: unit.topics ?? null,
          main: { read: unit.mainRead ?? '', examples: unit.mainExamples ?? '', problems: unit.mainProblems ?? '' },
          optional: { read: unit.optRead ?? '', examples: unit.optExamples ?? '', problems: unit.optProblems ?? '' },
          note: unit.note ?? null,
          ranges: unit.bookOnly === true ? [] : (unit.ranges ?? [[unit.startLec, unit.endLec]]),
          dueAfter: unit.bookOnly === true ? null : z.number().parse(this.#legacy.homeworkDueLec(unit)),
          pages: z.number().int().parse(this.#legacy.homeworkPages(unit)),
        })),
      }));
  }

  async #books() {
    const catalog = bookCatalogSchema.parse(await this.#app.readJson('src/data/bookQuestions.json'));
    return catalog.subjects.flatMap((subject) =>
      subject.books.map((book) => ({
        id: `${subject.subjectId}-${book.key}`,
        subjectKey: subject.subjectId,
        syllabusId: subject.docId,
        title: book.title,
        short: book.short,
        file: book.file,
        pdfPages: book.pages,
        chapters: book.chapters,
        sections: book.sections,
        questions: book.questions.map((row, index) => {
          const [id, label, chapter, section, page, unit, inSyllabus, box, note] = row;
          return {
            id: `bk-${subject.subjectId}-${book.key}-${id}`,
            label,
            chapter,
            section: section === '' ? null : section,
            sectionId: z.string().parse(this.#legacy.sectionId({ subject, book, row })),
            page,
            unit: unit === 0 ? null : unit,
            inSyllabus: inSyllabus === 1,
            box,
            position: book.ord[index] ?? index,
            note: note ?? null,
          };
        }),
      })),
    );
  }
}
