// cspell:words Phong
// The courses, their syllabus, material and library as the browser sees them, answered here with made-up data, so that
// every state can be reached quickly and as large as wanted. What a change does is done to the data too.
import type { Page } from '@playwright/test';

export interface Topic {
  id: string;
  number: string | null;
  title: string;
  group: string | null;
  name: string;
  addedByHand: boolean;
  flags: object[];
  subtopics: { id: string; title: string; flags: object[] }[];
}

export interface Unit {
  id: string;
  label: string;
  title: string;
  hours: string | null;
  flags: object[];
  topics: Topic[];
}

export interface Material {
  id: string;
  kind: 'IMAGE' | 'NOTE' | 'PAGE' | 'PDF' | 'SLIDES';
  title: string;
  url: string | null;
  markdown: string | null;
  published: boolean;
  version: number;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Person {
  id: string;
  displayName: string;
  email: string;
}

const AT = '2026-12-20T09:00:00Z';

export const topic = (id: string, title: string, more: Partial<Topic> = {}): Topic => ({
  id,
  number: null,
  title,
  group: null,
  name: title,
  addedByHand: false,
  flags: [],
  subtopics: [],
  ...more,
});

export const unit = (id: string, label: string, title: string, topics: Topic[]): Unit => ({
  id,
  label,
  title,
  hours: null,
  flags: [],
  topics,
});

export const material = (id: string, title: string, more: Partial<Material> = {}): Material => ({
  id,
  kind: 'NOTE',
  title,
  url: null,
  markdown: '# Week 1\n\nA line has $y = mx + c$.\n',
  published: false,
  version: 1,
  updatedAt: AT,
  deletedAt: null,
  ...more,
});

export const person = (id: string, displayName: string): Person => ({
  id,
  displayName,
  email: `${id}@example.com`,
});

export interface Start {
  readonly who?: 'owner' | 'student';
  readonly courseName?: string;
  readonly subjectName?: string;
  readonly short?: string;
  /** Null for a subject without a syllabus. */
  readonly units?: Unit[] | null;
  readonly materials?: Material[];
  readonly students?: Person[];
  readonly editors?: { person: Person; material: boolean; tests: boolean; grades: boolean }[];
  readonly people?: Person[];
  /** Whether the syllabus lists the first topic twice. */
  readonly hasRepeats?: boolean;
}

const field = (found: unknown, key: string): unknown =>
  typeof found === 'object' && found !== null ? Reflect.get(found, key) : undefined;
const words = (found: unknown): string => (typeof found === 'string' ? found : '');

const nodes = <Node>(list: readonly Node[]) => ({ nodes: list, total: list.length, endCursor: null });

/** Answers the API, and remembers what changed. */
export class CourseWorld {
  /** Operations that answer `INTERNAL`, or with another code. */
  public readonly failing = new Map<string, string>();
  /** Operations that do not answer at all. */
  public readonly silent = new Set<string>();
  public units: Unit[] | null;
  public materials: Material[];
  public students: Person[];
  public editors: NonNullable<Start['editors']>;
  public version = 1;
  readonly #page: Page;
  readonly #start: Start;
  #made = 0;

  public constructor(page: Page, start: Start = {}) {
    this.#page = page;
    this.#start = start;
    this.units = start.units === undefined ? CourseWorld.smallUnits() : start.units;
    this.materials = start.materials ?? [
      material('m1', 'Lines'),
      material('m2', 'Shading slides', { kind: 'SLIDES', url: 'https://example.com/shading', markdown: null }),
      material('m3', 'Curves', { published: true }),
    ];
    this.students = start.students ?? [person('dev', 'Dev Nair')];
    this.editors = start.editors ?? [{ person: person('eli', 'Eli Roy'), material: true, tests: false, grades: false }];
  }

  public static smallUnits(): Unit[] {
    return [
      unit('u1', 'Unit 1', 'Drawing lines', [
        topic('t1', 'Bresenham’s algorithm', { subtopics: [{ id: 's1', title: 'Integer steps', flags: [] }] }),
        topic('t2', 'Anti-aliasing'),
      ]),
      unit('u2', 'Unit 2', 'Shading', [topic('t3', 'Phong model')]),
    ];
  }

  public get subject() {
    return {
      id: 'graphics',
      name: this.#start.subjectName ?? 'Computer Graphics',
      short: this.#start.short ?? 'CG',
      slot: 1,
      can: { editSyllabus: this.#start.who !== 'student' },
    };
  }

  public get course() {
    return {
      id: 'course-1',
      name: this.#start.courseName ?? 'Computer Graphics',
      colour: '#b34444',
      visibility: 'ASSIGNED',
      subject: this.subject,
      can: { manage: true, editMaterial: true },
    };
  }

  public async start(): Promise<void> {
    await this.#page.route('**/api/v1/**', async (route) => {
      const isSession = route.request().url().endsWith('/session');
      await route.fulfill(isSession ? { json: { signedIn: true } } : { status: 204 });
    });
    await this.#page.route('**/api/graphql', async (route) => {
      const body: unknown = route.request().postDataJSON();
      const name = words(field(body, 'operationName'));
      if (this.silent.has(name)) return undefined;
      const code = this.failing.get(name);
      if (code !== undefined) {
        return route.fulfill({ json: { errors: [{ message: 'made up', extensions: { code, requestId: 'r' } }] } });
      }
      const data = this.#answer(name, field(body, 'variables'));
      return route.fulfill({ json: { data } });
    });
  }

  public syllabus(): object | null {
    if (this.units === null) return null;
    const first = this.units[0]?.topics[0];
    return {
      version: this.version,
      kind: 'PASTED',
      label: 'Pasted syllabus text',
      fileName: null,
      code: 'CS-301',
      rawText: 'Unit 1: Drawing lines\nBresenham’s algorithm',
      importedAt: AT,
      updatedAt: AT,
      editedAfterImport: false,
      units: this.units,
      repeats: first !== undefined && this.#start.hasRepeats === true ? [{ keep: first }] : [],
    };
  }

  #answer(name: string, variables: unknown): object {
    const isOwner = this.#start.who !== 'student';
    const input = field(variables, 'input');
    const id = words(field(variables, 'id'));
    const found = this.materials.find((one) => one.id === (id || words(field(input, 'id'))));
    const libraryItem = (one: Material) => ({ ...one, status: 'NOT_STARTED', course: this.course });
    // eslint-disable-next-line sonarjs/max-switch-cases -- One case for each operation the screens ask.
    switch (name) {
      case 'Viewer': {
        return {
          viewer: {
            id: 'viewer-1',
            displayName: 'Ana Rao',
            email: 'ana.rao@example.com',
            role: isOwner ? 'OWNER' : 'STUDENT',
            timeZone: 'Europe/Paris',
            dayEndsHour: 4,
            features: ['COURSE_MATERIAL'],
            can: {
              openAdmin: isOwner,
              managePeople: isOwner,
              manageFlags: isOwner,
              manageCourses: isOwner,
              createCourses: isOwner,
            },
          },
        };
      }
      case 'ManagedCourses': {
        return { managedCourses: [this.course] };
      }
      case 'Courses': {
        return { courses: [this.course] };
      }
      case 'Subjects': {
        return { subjects: [this.subject] };
      }
      case 'SyllabusSubjects': {
        return { courses: [{ id: 'course-1', subject: this.subject }] };
      }
      case 'Syllabus': {
        return { syllabus: this.syllabus() };
      }
      case 'ReceivedSyllabi': {
        return { receivedSyllabi: [] };
      }
      case 'PreviewSyllabus': {
        const units = (this.units ?? CourseWorld.smallUnits()).map((one) => ({ ...one }));
        return {
          previewSyllabus: { mode: 'LINES', problem: null, splitFromParagraphs: false, units, skipped: [] },
        };
      }
      case 'ImportSyllabus': {
        this.units = CourseWorld.smallUnits();
        this.version += 1;
        return { importSyllabus: this.syllabus() };
      }
      case 'RemoveSyllabus': {
        this.units = null;
        return { removeSyllabus: this.subject };
      }
      case 'ChangeSyllabus': {
        this.#change(field(variables, 'change'));
        this.version += 1;
        return { changeSyllabus: this.syllabus() };
      }
      case 'MergeRepeatedTopics': {
        this.version += 1;
        return { mergeRepeatedTopics: this.syllabus() };
      }
      case 'CourseStudents': {
        return { courseStudents: nodes(this.students) };
      }
      case 'CourseEditors': {
        return { courseEditors: this.editors };
      }
      case 'People': {
        const list = (this.#start.people ?? [person('finn', 'Finn Das')]).map((one) => ({
          ...one,
          role: 'STUDENT',
          status: 'ACTIVE',
          emailConfirmed: true,
          joinedAt: AT,
          lastSeenAt: AT,
          courses: [],
        }));
        return { people: nodes(list) };
      }
      case 'GiveCourse': {
        this.students = [...this.students, person('finn', 'Finn Das')];
        return { giveCourse: { id: 'course-1' } };
      }
      case 'TakeCourse': {
        this.students = this.students.filter((one) => one.id !== field(variables, 'personId'));
        return { takeCourse: { id: 'course-1' } };
      }
      case 'SetCourseEditor': {
        const who = field(input, 'personId');
        const switches = {
          material: field(input, 'material') === true,
          tests: field(input, 'tests') === true,
          grades: field(input, 'grades') === true,
        };
        const isLeft = Object.values(switches).some(Boolean);
        this.editors = this.editors
          .filter((one) => isLeft || one.person.id !== who)
          .map((one) => (one.person.id === who ? { ...one, ...switches } : one));
        return { setCourseEditor: { id: 'course-1' } };
      }
      case 'CreateCourse': {
        return { createCourse: this.course };
      }
      case 'UpdateCourse': {
        return { updateCourse: this.course };
      }
      case 'CourseMaterial': {
        const isDeleted = field(variables, 'deleted') === true;
        return { courseMaterial: this.materials.filter((one) => (one.deletedAt !== null) === isDeleted) };
      }
      case 'MaterialItem': {
        return { materialItem: found };
      }
      case 'AddMaterial': {
        this.#made += 1;
        const added = material(`new-${String(this.#made)}`, words(field(input, 'title')), {
          url: words(field(input, 'url')) || null,
          markdown: words(field(input, 'markdown')) || null,
        });
        this.materials = [...this.materials, added];
        return { addMaterial: added };
      }
      case 'UpdateMaterial': {
        Object.assign(found ?? {}, { title: words(field(input, 'title')) || found?.title });
        return { updateMaterial: found };
      }
      case 'SetMaterialPublished': {
        Object.assign(found ?? {}, { published: field(variables, 'published') === true });
        return { setMaterialPublished: found };
      }
      case 'MoveMaterial': {
        this.#shift(this.materials, id, field(variables, 'direction') === 'UP' ? -1 : 1);
        return { moveMaterial: found };
      }
      case 'DeleteMaterial': {
        Object.assign(found ?? {}, { deletedAt: AT, published: false });
        return { deleteMaterial: found };
      }
      case 'RestoreMaterial': {
        Object.assign(found ?? {}, { deletedAt: null });
        return { restoreMaterial: found };
      }
      case 'Library': {
        const published = this.materials.filter((one) => one.published);
        return { library: published.map((one) => libraryItem({ ...one, markdown: null })) };
      }
      case 'LibraryNote': {
        return { libraryMaterial: found === undefined ? null : libraryItem(found) };
      }
      case 'SetMaterialStatus': {
        return {
          setMaterialStatus: { ...libraryItem(found ?? material(id, '')), status: field(variables, 'status') },
        };
      }
      default: {
        throw new Error(`The test has no answer for ${name}`);
      }
    }
  }

  #shift(list: { id: string }[], id: string, by: number): void {
    const from = list.findIndex((one) => one.id === id);
    const [moved] = from === -1 ? [] : list.splice(from, 1);
    if (moved !== undefined) list.splice(from + by, 0, moved);
  }

  /** The changes by hand that the tests make. */
  #change(change: unknown): void {
    const units = this.units ?? [];
    this.units = units;
    const move = (list: { id: string }[], found: unknown) => {
      this.#shift(list, words(field(found, 'id')), field(found, 'direction') === 'UP' ? -1 : 1);
    };
    for (const one of units) {
      one.topics = one.topics.filter((found) => found.id !== field(change, 'deleteTopic'));
      for (const found of one.topics) {
        found.subtopics = found.subtopics.filter((sub) => sub.id !== field(change, 'deleteSubtopic'));
      }
    }
    this.units = units.filter((one) => one.id !== field(change, 'deleteUnit'));
    if (field(change, 'moveUnit') !== undefined) move(this.units, field(change, 'moveUnit'));
    const topicMove = field(change, 'moveTopic');
    if (topicMove !== undefined) {
      const holder = units.find((one) => one.topics.some((found) => found.id === field(topicMove, 'id')));
      if (holder !== undefined) move(holder.topics, topicMove);
    }
    const added = field(change, 'addTopic');
    if (added !== undefined) {
      const title = words(field(added, 'title'));
      this.#made += 1;
      units.find((one) => one.id === field(added, 'unitId'))?.topics.push(topic(`new-${String(this.#made)}`, title));
    }
    const addedUnit = field(change, 'addUnit');
    if (addedUnit !== undefined) {
      this.#made += 1;
      this.units.push(
        unit(`new-${String(this.#made)}`, words(field(addedUnit, 'label')), words(field(addedUnit, 'title')), []),
      );
    }
    const renamed = field(change, 'updateTopic');
    if (renamed === undefined) return;
    const all = units.flatMap((one) => one.topics);
    for (const found of all) {
      if (found.id === field(renamed, 'id')) found.title = words(field(renamed, 'title')) || found.title;
    }
  }
}

export const COURSE_PAGE = '/admin/courses/view?id=course-1';
export const IMPORT_PAGE = '/admin/courses/syllabus?subject=graphics&course=course-1';
