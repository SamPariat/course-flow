import '@/shared/ui/markdown/sound-dom.test-support';

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { viewerAnswer } from '@/features/shell/view/answers';
import type {
  CourseEditorsQuery,
  CourseStudentsQuery,
  ManagedCoursesQuery,
  MaterialItemQuery,
  PeopleQuery,
  SubjectsQuery,
} from '@/shared/graphql/documents.gen';
import { renderView } from '@/shared/providers/view-harness';
import type { Reply, Request, Respond } from '@/shared/providers/view-model-harness';
import { ConfirmProvider } from '@/shared/ui/confirm';
import { unsavedWork } from '@/shared/ui/unsaved-work';

import { messages } from '../../../../../messages/en';
import { AdminHome } from '../admin-home';

import { CourseViewPage } from './course-view-page';
import { CoursesPage } from './courses-page';

const at = vi.hoisted(() => ({ path: '/admin/courses', search: '', push: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => at.path,
  useRouter: () => ({ push: at.push }),
  useSearchParams: () => new URLSearchParams(at.search),
}));

/** What the syllabus says of itself, which is the syllabus screens' own to work out. */
const syllabus = vi.hoisted(() => ({ hasTrouble: false }));
vi.mock('@/features/syllabus/viewmodel/use-syllabus-trouble', () => ({
  useSyllabusTrouble: (subjectId: string) => subjectId === 'os' && syllabus.hasTrouble,
}));

type Course = ManagedCoursesQuery['managedCourses'][number];
type Item = MaterialItemQuery['materialItem'];

const subject = { id: 'os', name: 'Operating Systems', short: 'OS', slot: 1 };
const os: Course = {
  id: 'os_1',
  name: 'Operating Systems I',
  colour: '#e76624',
  visibility: 'ASSIGNED',
  subject,
  can: { manage: true, editMaterial: true },
};
const ben = { id: '00000000-0000-4000-8000-000000000002', displayName: 'Ben Shah', email: 'ben@example.com' };
const cara = { id: '00000000-0000-4000-8000-000000000003', displayName: 'Cara Das', email: 'cara@example.com' };
const personRow = (person: typeof ben): PeopleQuery['people']['nodes'][number] => ({
  ...person,
  role: 'STUDENT',
  status: 'ACTIVE',
  emailConfirmed: true,
  joinedAt: '2026-10-01T00:00:00Z',
  lastSeenAt: null,
  courses: [],
});
const note: Item = {
  id: '00000000-0000-4000-8000-00000000000a',
  kind: 'NOTE',
  title: 'Week 1',
  url: null,
  markdown: 'Processes',
  published: false,
  version: 3,
  updatedAt: '2026-12-01T00:00:00Z',
  deletedAt: null,
};

/** The present state the stand-in API answers from, so that a test can change it under the page. */
interface State {
  courses: Course[];
  material: Item[];
  students: CourseStudentsQuery['courseStudents']['nodes'];
  editors: CourseEditorsQuery['courseEditors'];
  subjects: SubjectsQuery['subjects'];
}

const ok = (data: unknown): Reply => ({ status: 200, data: { data } });
const CONFLICT: Reply = { status: 200, data: { errors: [{ message: 'm', extensions: { code: 'CONFLICT' } }] } };

const Body = z.object({ variables: z.record(z.string(), z.unknown()) });
const variablesOf = (request: Request) => Body.parse(request.body).variables;

type Answer = ReturnType<Respond>;

interface Drawn {
  readonly role?: 'editor' | 'owner' | 'student';
  readonly state?: Partial<State>;
  /** What a test answers in the stand-in's place. */
  override?(request: Request, change: (next: Partial<State>) => void): Answer | undefined;
}

function draw(view: React.ReactNode, drawn: Drawn = {}) {
  const { role = 'owner', state: start = {} } = drawn;
  const state: State = {
    courses: [os],
    material: [],
    students: [],
    editors: [],
    subjects: [subject],
    ...start,
  };
  const change = (next: Partial<State>) => {
    Object.assign(state, next);
  };
  const usual = (request: Request): Reply => {
    switch (request.operation ?? '') {
      case 'Viewer': {
        const answer = viewerAnswer(role === 'owner');
        if (role === 'editor') Object.assign(answer.data.data.viewer.can, { openAdmin: true, manageCourses: true });
        return answer;
      }
      case 'ManagedCourses': {
        return ok({ managedCourses: state.courses });
      }
      case 'Subjects': {
        return ok({ subjects: state.subjects });
      }
      case 'CourseStudents': {
        return ok({ courseStudents: { nodes: state.students, total: state.students.length, endCursor: null } });
      }
      case 'CourseEditors': {
        return ok({ courseEditors: state.editors });
      }
      case 'People': {
        return ok({ people: { nodes: [personRow(ben), personRow(cara)], total: 2, endCursor: null } });
      }
      case 'CourseMaterial': {
        // A list carries no note's text.
        const { deleted } = variablesOf(request);
        const listed = state.material.filter((item) => Boolean(item.deletedAt) === deleted);
        return ok({ courseMaterial: listed.map((item) => ({ ...item, markdown: null })) });
      }
      case 'MaterialItem': {
        return ok({ materialItem: state.material.find((item) => item.id === variablesOf(request)['id']) });
      }
      default: {
        return ok({});
      }
    }
  };
  const respond: Respond = (request): Answer =>
    request.url === '/session'
      ? { status: 200, data: { signedIn: true } }
      : (drawn.override?.(request, change) ?? usual(request));

  const result = renderView(<ConfirmProvider>{view}</ConfirmProvider>, messages, respond);
  const operations = () => result.sent.map((request) => request.operation);
  const variables = (operation: string) =>
    result.sent.filter((request) => request.operation === operation).map((request) => variablesOf(request));
  return { ...result, state, operations, variables };
}

function openTab(tab: string, options?: Drawn) {
  at.path = '/admin/courses/view';
  at.search = `id=os_1&tab=${tab}`;
  return draw(<CourseViewPage />, options);
}

const type = (label: string | RegExp, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const answer = async (question: string, button: string) => {
  const dialog = await screen.findByRole('alertdialog', { name: question });
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
};

afterEach(() => {
  cleanup();
  at.path = '/admin/courses';
  at.search = '';
  at.push.mockReset();
  syllabus.hasTrouble = false;
});

describe('Admin → Courses, who sees what', () => {
  it('is a page that does not exist for a student, and asks for no course', async () => {
    const { operations } = draw(<CoursesPage />, { role: 'student' });
    expect(await screen.findByRole('link', { name: 'Go to dashboard' })).toBeTruthy();
    expect(operations()).not.toContain('ManagedCourses');
  });

  it('opens at /admin for an editor, who sees no other section and cannot make courses', async () => {
    at.path = '/admin';
    draw(<AdminHome />, { role: 'editor' });
    expect(await screen.findByRole('link', { name: 'Operating Systems I' })).toBeTruthy();
    const sections = within(screen.getByRole('navigation', { name: 'Admin pages' })).getAllByRole('link');
    expect(sections.map((link) => [link.textContent, link.getAttribute('aria-current')])).toEqual([
      ['Courses', 'page'],
    ]);
    expect(screen.queryByRole('button', { name: 'New course' })).toBeNull();
  });

  it('opens People at /admin for an owner', async () => {
    at.path = '/admin';
    draw(<AdminHome />);
    const sections = await screen.findByRole('navigation', { name: 'Admin pages' });
    expect(within(sections).getByRole('link', { name: 'People' }).getAttribute('aria-current')).toBe('page');
    expect(await screen.findByRole('textbox', { name: 'Search by name or e-mail' })).toBeTruthy();
  });

  it('gives an editor the syllabus and the material only, and asks nothing of the owner’s', async () => {
    const theirs = { ...os, can: { manage: false, editMaterial: true } };
    const { operations } = openTab('details', { role: 'editor', state: { courses: [theirs] } });
    const tabs = await screen.findByRole('navigation', { name: 'Course' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Syllabus', 'Material']);
    expect(within(tabs).getByRole('link', { name: 'Material' }).getAttribute('aria-current')).toBe('page');
    await screen.findByText('No material yet.');
    for (const owners of ['Subjects', 'CourseStudents', 'CourseEditors', 'People']) {
      expect(operations()).not.toContain(owners);
    }
  });

  it('says there is no such page for a course that is not theirs', async () => {
    at.search = 'id=other';
    draw(<CourseViewPage />);
    expect(await screen.findByRole('link', { name: 'Go to dashboard' })).toBeTruthy();
  });
});

/** Opens the form and writes a course with a new subject into it. */
const fill = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'New course' }));
  type('Course name', ' Networks ');
  type('Subject name', 'Computer Networks');
  type('Short code, such as OS', 'CN');
};

describe('New course', () => {
  const made: Course = { ...os, id: 'networks', name: 'Networks' };
  it('sends a new subject with the course, once, and opens it', async () => {
    const { variables } = draw(<CoursesPage />, {
      override: ({ operation }) => (operation === 'CreateCourse' ? ok({ createCourse: made }) : undefined),
    });
    await fill();
    press('Make the course');
    press(/Make the course|Working/);
    await waitFor(() => {
      expect(at.push).toHaveBeenCalledWith('/admin/courses/view?id=networks');
    });
    expect(variables('CreateCourse')).toEqual([
      {
        input: {
          name: 'Networks',
          colour: '#338ced',
          visibility: 'ASSIGNED',
          newSubject: { name: 'Computer Networks', short: 'CN' },
        },
      },
    ]);
  });

  it('does not move somebody who left before it was made', async () => {
    const late = Promise.withResolvers<Reply>();
    const { operations, unmount } = draw(<CoursesPage />, {
      override: ({ operation }): Answer | undefined => (operation === 'CreateCourse' ? late.promise : undefined),
    });
    await fill();
    press('Make the course');
    await waitFor(() => {
      expect(operations()).toContain('CreateCourse');
    });
    unmount();
    late.resolve(ok({ createCourse: made }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(at.push).not.toHaveBeenCalled();
  });

  it('sends nothing while a name is missing', async () => {
    const { operations } = draw(<CoursesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'New course' }));
    press('Make the course');
    await waitFor(() => {
      expect(screen.getByLabelText('Course name').getAttribute('aria-invalid')).toBe('true');
    });
    expect(screen.getByLabelText('Subject name').getAttribute('aria-invalid')).toBe('true');
    expect(operations()).not.toContain('CreateCourse');
  });

  it('does not make it again when only the answer was lost', async () => {
    const { operations } = draw(<CoursesPage />, {
      override: ({ operation }, change) => {
        if (operation !== 'CreateCourse') return;
        change({ courses: [os, made] });
        return 'lost';
      },
    });
    await fill();
    press('Make the course');
    await waitFor(() => {
      expect(at.push).toHaveBeenCalledWith('/admin/courses/view?id=networks');
    });
    expect(operations().filter((name) => name === 'CreateCourse')).toHaveLength(1);
  });

  it('keeps what was typed when the course did not arrive, and can be sent again', async () => {
    let isUp = false;
    const { operations } = draw(<CoursesPage />, {
      override: ({ operation }) => {
        if (operation !== 'CreateCourse') return;
        return isUp ? ok({ createCourse: made }) : 'lost';
      },
    });
    await fill();
    press('Make the course');
    expect(await screen.findByText(/We got no answer/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Course name').value).toBe(' Networks ');
    isUp = true;
    press('Make the course');
    await waitFor(() => {
      expect(at.push).toHaveBeenCalled();
    });
    expect(operations().filter((name) => name === 'CreateCourse')).toHaveLength(2);
  });

  it('asks what is there before sending again, when it could not ask at first', async () => {
    let isUp = true;
    const { operations } = draw(<CoursesPage />, {
      override: ({ operation }, change) => {
        if (operation === 'CreateCourse') {
          change({ courses: [os, made] });
          isUp = false;
          return 'lost';
        }
        return operation === 'ManagedCourses' && !isUp ? 'lost' : undefined;
      },
    });
    await fill();
    press('Make the course');
    expect(await screen.findByText(/We cannot tell yet/)).toBeTruthy();
    isUp = true;
    press('Make the course');
    await waitFor(() => {
      expect(at.push).toHaveBeenCalledWith('/admin/courses/view?id=networks');
    });
    expect(operations().filter((name) => name === 'CreateCourse')).toHaveLength(1);
  });

  it('says at the short code that another subject has it', async () => {
    draw(<CoursesPage />, {
      override: ({ operation }) => (operation === 'CreateCourse' ? CONFLICT : undefined),
    });
    await fill();
    press('Make the course');
    await waitFor(() => {
      expect(screen.getByLabelText('Short code, such as OS').getAttribute('aria-invalid')).toBe('true');
    });
  });
});

describe('Details', () => {
  const open: Course = { ...os, visibility: 'EVERYONE' };

  it('warns who loses a course before limiting it, and sends only what changed', async () => {
    const { variables, operations } = openTab('details', {
      state: { courses: [open], students: [ben] },
      override: ({ operation }) => (operation === 'UpdateCourse' ? ok({ updateCourse: os }) : undefined),
    });
    fireEvent.click(await screen.findByRole('radio', { name: 'Only people it is given to' }));
    expect(screen.getByText('Everybody you have not given it to loses it at once.')).toBeTruthy();
    // How many were given it is known.
    await waitFor(() => {
      expect(operations()).toContain('CourseStudents');
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    press('Save the course');
    const dialog = await screen.findByRole('alertdialog', { name: /Limit Operating Systems I/ });
    expect(dialog.textContent).toContain('1 person was given it. Everybody else loses it at once.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(variables('UpdateCourse')).toEqual([]);
    press('Save the course');
    await answer('Limit Operating Systems I to the people you give it to?', 'Limit the course');
    await waitFor(() => {
      expect(variables('UpdateCourse')).toEqual([{ id: 'os_1', input: { visibility: 'ASSIGNED' } }]);
    });
  });

  it('puts the subject’s name right, and says when another has the short code', async () => {
    const { variables } = openTab('details', {
      override: ({ operation }) => (operation === 'UpdateSubject' ? CONFLICT : undefined),
    });
    await screen.findByRole('button', { name: 'Save the subject' });
    type('Short code, such as OS', 'CN');
    press('Save the subject');
    await waitFor(() => {
      expect(screen.getByLabelText('Short code, such as OS').getAttribute('aria-invalid')).toBe('true');
    });
    expect(screen.getByLabelText<HTMLInputElement>('Short code, such as OS').value).toBe('CN');
    expect(variables('UpdateSubject')).toEqual([{ id: 'os', input: { name: 'Operating Systems', short: 'CN' } }]);
  });
});

describe('People of a course', () => {
  it('takes the course from a student after asking, and moves the focus on', async () => {
    const { variables } = openTab('people', {
      state: { students: [ben] },
      override: ({ operation }) => (operation === 'TakeCourse' ? ok({ takeCourse: { id: 'os_1' } }) : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Take the course from Ben Shah' }));
    await answer('Take the course from Ben Shah?', 'Take it');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Search the course’s students' }));
    });
    expect(variables('TakeCourse')).toEqual([{ courseId: 'os_1', personId: ben.id }]);
  });

  it('gives the course to several at once', async () => {
    const { variables } = openTab('people', {
      override: ({ operation }) => (operation === 'GiveCourse' ? ok({ giveCourse: { id: 'os_1' } }) : undefined),
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: /Ben Shah/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Cara Das/ }));
    press('Give the course to 2 people');
    await waitFor(() => {
      expect(screen.getByText('Nobody chosen')).toBeTruthy();
    });
    expect(variables('GiveCourse')).toEqual([{ courseId: 'os_1', personIds: [ben.id, cara.id] }]);
  });

  it('changes one of an editor’s switches, and asks before the last one goes', async () => {
    const { variables } = openTab('people', {
      state: { editors: [{ person: ben, material: true, tests: false, grades: false }] },
      override: ({ operation }) =>
        operation === 'SetCourseEditor' ? ok({ setCourseEditor: { id: 'os_1' } }) : undefined,
    });
    fireEvent.click(await screen.findByRole('switch', { name: 'Tests for Ben Shah' }));
    await waitFor(() => {
      expect(variables('SetCourseEditor')).toEqual([
        { input: { courseId: 'os_1', personId: ben.id, material: true, tests: true, grades: false } },
      ]);
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Material for Ben Shah' }));
    await answer('Stop Ben Shah editing this course?', 'Remove editor');
    await waitFor(() => {
      expect(variables('SetCourseEditor')).toHaveLength(2);
    });
  });
});

describe('Material', () => {
  const warning =
    'Whoever has this link may be able to open the file. Its sharing setting, for example in Google Drive, decides that, not CourseFlow.';

  it('adds a link with the warning under its address, and refuses one that is not https', async () => {
    const { variables } = openTab('material', {
      override: ({ operation }) => (operation === 'AddMaterial' ? ok({ addMaterial: note }) : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a link' }));
    const address = await screen.findByLabelText('Address');
    const described = address.getAttribute('aria-describedby') ?? '';
    expect(document.querySelector(`[id="${CSS.escape(described)}"]`)?.textContent).toBe(warning);
    type('Title', 'Slides');
    // eslint-disable-next-line unicorn/prefer-https -- what has to be refused.
    type('Address', 'http://example.com/a');
    press('Add as a draft');
    await waitFor(() => {
      expect(address.getAttribute('aria-invalid')).toBe('true');
    });
    expect(variables('AddMaterial')).toEqual([]);
    type('Address', 'https://example.com/a');
    press('Add as a draft');
    await waitFor(() => {
      expect(screen.queryByLabelText('Address')).toBeNull();
    });
    expect(variables('AddMaterial')).toEqual([
      { input: { courseId: 'os_1', kind: 'PDF', title: 'Slides', url: 'https://example.com/a' } },
    ]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a link' }));
  });

  it('reads a note from a file, and refuses one of another kind', async () => {
    openTab('material');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    const chooser = await screen.findByLabelText(/Read from a file/);
    fireEvent.change(chooser, { target: { files: [new File(['x'], 'a.pdf')] } });
    expect(await screen.findByText('Choose a file that ends in .md, .markdown or .txt.')).toBeTruthy();
    fireEvent.change(chooser, { target: { files: [new File(['# Threads'], 'a.md')] } });
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLTextAreaElement>('Text, in Markdown').value).toBe('# Threads');
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Preview' }));
    expect(screen.getByRole('heading', { name: 'Threads' })).toBeTruthy();
  });

  it('keeps what was typed when somebody else changed the note, and offers theirs', async () => {
    let hasChanged = false;
    const theirs = { ...note, markdown: 'Theirs', version: 4 };
    const { variables } = openTab('material', {
      state: { material: [note] },
      override: (request, change) => {
        if (request.operation !== 'UpdateMaterial') return;
        if (hasChanged) return ok({ updateMaterial: { ...theirs, markdown: 'Mine', version: 5 } });
        hasChanged = true;
        change({ material: [theirs] });
        return CONFLICT;
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Week 1' }));
    await screen.findByLabelText('Text, in Markdown');
    type('Text, in Markdown', 'Mine');
    press('Save');
    const said = await screen.findByText(/Somebody else changed this/);
    expect(said).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Text, in Markdown').value).toBe('Mine');
    expect(screen.getByText('Theirs')).toBeTruthy();
    press('Keep mine and save over it');
    press('Save');
    await waitFor(() => {
      expect(screen.queryByLabelText('Text, in Markdown')).toBeNull();
    });
    expect(variables('UpdateMaterial')).toEqual([
      { input: { id: note.id, baseVersion: 3, markdown: 'Mine' } },
      { input: { id: note.id, baseVersion: 4, markdown: 'Mine' } },
    ]);
  });

  it('takes theirs into the form when asked', async () => {
    openTab('material', {
      state: { material: [note] },
      override: (request, change) => {
        if (request.operation !== 'UpdateMaterial') return;
        change({ material: [{ ...note, title: 'Week one', version: 4 }] });
        return CONFLICT;
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Week 1' }));
    await screen.findByLabelText('Title');
    type('Title', 'Mine');
    press('Save');
    fireEvent.click(await screen.findByRole('button', { name: 'Use the newer version' }));
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Week one');
  });

  it('asks before throwing away what was typed', async () => {
    openTab('material');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    await screen.findByLabelText('Title');
    type('Title', 'Half done');
    press('Close');
    await answer('Discard what you typed?', 'Cancel');
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Half done');
  });

  it('keeps what was typed while another tab is looked at', async () => {
    const syllabusOf = { ...subject, can: { editSyllabus: true } };
    const view = openTab('material', {
      override: ({ operation }) => {
        if (operation === 'SyllabusSubjects') return ok({ courses: [{ id: 'os_1', subject: syllabusOf }] });
        if (operation === 'ReceivedSyllabi') return ok({ receivedSyllabi: [] });
        return operation === 'Syllabus' ? ok({ syllabus: null }) : undefined;
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    await screen.findByLabelText('Title');
    type('Title', 'Half done');
    at.search = 'id=os_1&tab=syllabus';
    view.rerenderWith(
      <ConfirmProvider>
        <CourseViewPage />
      </ConfirmProvider>,
    );
    expect(await screen.findByText('Syllabus not uploaded yet')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Half done');
  });

  it('publishes, moves and deletes, and brings back what was deleted', async () => {
    const second = { ...note, id: '00000000-0000-4000-8000-00000000000b', title: 'Week 2' };
    const { variables } = openTab('material', {
      state: { material: [note, second] },
      override: (request, change) => {
        const { operation } = request;
        if (operation === 'SetMaterialPublished') return ok({ setMaterialPublished: note });
        if (operation === 'MoveMaterial') {
          change({ material: [second, note] });
          return ok({ moveMaterial: second });
        }
        if (operation === 'DeleteMaterial') {
          change({ material: [second, { ...note, deletedAt: '2026-12-20T00:00:00Z' }] });
          return ok({ deleteMaterial: note });
        }
        return operation === 'RestoreMaterial' ? ok({ restoreMaterial: note }) : undefined;
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Publish Week 1' }));
    await waitFor(() => {
      expect(variables('SetMaterialPublished')).toEqual([{ id: note.id, published: true }]);
    });
    press('Move Week 2 up');
    await waitFor(() => {
      // Week 2 is first now, where it cannot go further up: the focus is on the other arrow.
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Week 2 down' }));
    });
    press('Delete Week 1');
    await answer('Delete Week 1?', 'Delete');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Edit Week 1' })).toBeNull();
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Deleted' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restore Week 1' }));
    await waitFor(() => {
      expect(variables('RestoreMaterial')).toEqual([{ id: note.id }]);
    });
  });
});

const hasCloseGuard = () => {
  const event = new Event('beforeunload', { cancelable: true });
  dispatchEvent(event);
  return event.defaultPrevented;
};

describe('Leaving with unsaved work', () => {
  it('asks while a note is written, but not to look at another tab', async () => {
    openTab('material');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    expect(hasCloseGuard()).toBe(false);
    await screen.findByLabelText('Title');
    type('Title', 'Half done');
    expect(hasCloseGuard()).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Syllabus' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'All courses' }));
    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeTruthy();
  });

  it('asks while the course or its subject is changed', async () => {
    openTab('details');
    await screen.findByRole('button', { name: 'Save the subject' });
    expect(hasCloseGuard()).toBe(false);
    type('Short code, such as OS', 'CN');
    expect(hasCloseGuard()).toBe(true);
    type('Short code, such as OS', 'OS');
    expect(hasCloseGuard()).toBe(false);
    type('Course name', 'Another');
    expect(hasCloseGuard()).toBe(true);
  });

  it('asks while a new course is written', async () => {
    draw(<CoursesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'New course' }));
    expect(hasCloseGuard()).toBe(false);
    type('Course name', 'Networks');
    expect(hasCloseGuard()).toBe(true);
  });
});

const second: Item = { ...note, id: '00000000-0000-4000-8000-00000000000b', title: 'Week 2' };
const saidSaved = async () =>
  screen.findByText((_, element) => element?.tagName === 'P' && element.textContent === '“Week 1” was saved.');
const textBox = async () => screen.findByLabelText<HTMLTextAreaElement>('Text, in Markdown');

describe('A note that is being saved', () => {
  it('cannot be typed into until the answer is there, and then says it was saved', async () => {
    const late = Promise.withResolvers<Reply>();
    openTab('material', {
      state: { material: [note] },
      override: ({ operation }): Answer | undefined => (operation === 'UpdateMaterial' ? late.promise : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Week 1' }));
    fireEvent.change(await textBox(), { target: { value: 'First part' } });
    press('Save');
    const box = await textBox();
    await waitFor(() => {
      expect(box.readOnly).toBe(true);
    });
    expect(screen.getByLabelText<HTMLInputElement>('Title').readOnly).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>(/Read from a file/).disabled).toBe(true);
    late.resolve(ok({ updateMaterial: { ...note, markdown: 'First part', version: 4 } }));
    expect(await saidSaved()).toBeTruthy();
    expect(screen.queryByLabelText('Text, in Markdown')).toBeNull();
  });

  it('does not close another editor that was opened meanwhile', async () => {
    const late = Promise.withResolvers<Reply>();
    openTab('material', {
      state: { material: [note, second] },
      override: ({ operation }): Answer | undefined => (operation === 'UpdateMaterial' ? late.promise : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Week 1' }));
    fireEvent.change(await textBox(), { target: { value: 'First part' } });
    press('Save');
    press('Add a note');
    await answer('Discard what you typed?', 'Discard');
    await screen.findByRole('heading', { name: 'New note' });
    type('Title', 'The next one');
    late.resolve(ok({ updateMaterial: { ...note, markdown: 'First part', version: 4 } }));
    await saidSaved();
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('The next one');
  });
});

describe('The list of material', () => {
  it('asks for a note’s text only when the note is opened', async () => {
    const { operations, variables } = openTab('material', { state: { material: [note] } });
    await screen.findByRole('button', { name: 'Edit Week 1' });
    expect(operations()).not.toContain('MaterialItem');
    press('Edit Week 1');
    const box = await textBox();
    expect(box.value).toBe('Processes');
    expect(variables('MaterialItem')).toEqual([{ id: note.id }]);
  });

  it('gives the focus to a moved row once, not again later', async () => {
    const { variables } = openTab('material', {
      state: { material: [note, second] },
      override: ({ operation }, change) => {
        if (operation === 'MoveMaterial') {
          change({ material: [second, note] });
          return ok({ moveMaterial: second });
        }
        if (operation !== 'SetMaterialPublished') return;
        change({ material: [second, { ...note, published: true }] });
        return ok({ setMaterialPublished: note });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Move Week 2 up' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Week 2 down' }));
    });
    const publish = screen.getByRole('button', { name: 'Publish Week 1' });
    publish.focus();
    fireEvent.click(publish);
    await screen.findByRole('button', { name: 'Unpublish Week 1' });
    expect(variables('SetMaterialPublished')).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Unpublish Week 1' }));
  });
});

const said = (words: string) =>
  screen.queryByText((_, element) => element?.getAttribute('role') === 'status' && element.textContent === words);

describe('A form of material that is put away', () => {
  const published: Item = { ...second, kind: 'PDF', url: 'https://example.com/a', published: false };

  it.each(['Edit Week 1', 'Edit Week 2', 'Add a link', 'Add a note'])(
    'gives the focus back to “%s”, which opened it',
    async (name) => {
      openTab('material', { state: { material: [note, published] } });
      const opener = await screen.findByRole('button', { name });
      opener.focus();
      fireEvent.click(opener);
      await screen.findByLabelText('Title');
      press('Close');
      await waitFor(() => {
        expect(document.activeElement).toBe(opener);
      });
    },
  );

  it('gives it back after saving too', async () => {
    openTab('material', {
      state: { material: [note] },
      override: ({ operation }) => (operation === 'UpdateMaterial' ? ok({ updateMaterial: note }) : undefined),
    });
    const opener = await screen.findByRole('button', { name: 'Edit Week 1' });
    fireEvent.click(opener);
    fireEvent.change(await textBox(), { target: { value: 'First part' } });
    press('Save');
    await saidSaved();
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });

  it('gives it to “Add a note” when the opener is gone', async () => {
    openTab('material', { state: { material: [note] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Week 1' }));
    await textBox();
    fireEvent.click(screen.getByRole('radio', { name: 'Deleted' }));
    press('Close');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a note' }));
    });
  });
});

describe('A note half written when the page is left without asking', () => {
  const page = (
    <ConfirmProvider>
      <CourseViewPage />
    </ConfirmProvider>
  );
  /** Away as the Back button goes, and back again. */
  const goAndReturn = (view: ReturnType<typeof openTab>) => {
    view.rerenderWith(<ConfirmProvider>{null}</ConfirmProvider>);
    view.rerenderWith(page);
  };

  it('is there again, still unsaved', async () => {
    const view = openTab('material');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    await screen.findByLabelText('Title');
    type('Title', 'Half');
    fireEvent.change(await textBox(), { target: { value: 'half written' } });
    goAndReturn(view);
    const box = await textBox();
    expect(box.value).toBe('half written');
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Half');
    expect(hasCloseGuard()).toBe(true);
    expect(unsavedWork.isAny).toBe(true);
    expect(view.container.materialDrafts.isEmpty).toBe(false);
  });

  it('keeps the version it was based on, so that a newer one is not written over', async () => {
    const view = openTab('material', {
      state: { material: [note] },
      override: ({ operation }) => (operation === 'UpdateMaterial' ? CONFLICT : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Week 1' }));
    fireEvent.change(await textBox(), { target: { value: 'Mine' } });
    goAndReturn(view);
    const box = await textBox();
    expect(box.value).toBe('Mine');
    press('Save');
    await screen.findByText(/Somebody else changed this/);
    expect(view.variables('UpdateMaterial')).toEqual([{ input: { id: note.id, baseVersion: 3, markdown: 'Mine' } }]);
  });

  it.each([
    [
      'discarded',
      async () => {
        press('Close');
        await answer('Discard what you typed?', 'Discard');
      },
    ],
    [
      'saved',
      async () => {
        press('Add as a draft');
        await saidSaved();
      },
    ],
    [
      'typed away',
      async () => {
        type('Title', '');
        fireEvent.change(await textBox(), { target: { value: '' } });
        press('Close');
      },
    ],
  ])('is forgotten once it is %s', async (_, leave) => {
    const view = openTab('material', {
      override: ({ operation }) => (operation === 'AddMaterial' ? ok({ addMaterial: note }) : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    await screen.findByLabelText('Title');
    type('Title', 'Week 1');
    fireEvent.change(await textBox(), { target: { value: 'half written' } });
    await leave();
    goAndReturn(view);
    await screen.findByRole('button', { name: 'Add a note' });
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(view.container.materialDrafts.isEmpty).toBe(true);
  });

  it('is forgotten when the person signs out', async () => {
    const view = openTab('material');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    await screen.findByLabelText('Title');
    type('Title', 'Half');
    view.rerenderWith(<ConfirmProvider>{null}</ConfirmProvider>);
    view.container.gate.signedOut();
    expect(view.container.materialDrafts.isEmpty).toBe(true);
  });
});

const without = (items: Item[], title: string) => items.filter((item) => item.title !== title);

describe('What is said of a change to material', () => {
  it('says what was published, unpublished, moved, deleted and restored', async () => {
    let now = [note, second];
    openTab('material', {
      state: { material: now },
      override: (request, change) => {
        const set = (next: Item[]) => {
          now = next;
          change({ material: next });
        };
        switch (request.operation ?? '') {
          case 'SetMaterialPublished': {
            const published = variablesOf(request)['published'] === true;
            set([{ ...note, published }, second]);
            return ok({ setMaterialPublished: note });
          }
          case 'MoveMaterial': {
            set([second, note]);
            return ok({ moveMaterial: second });
          }
          case 'DeleteMaterial': {
            set([...without(now, 'Week 1'), { ...note, deletedAt: '2026-12-20T00:00:00Z' }]);
            return ok({ deleteMaterial: note });
          }
          case 'RestoreMaterial': {
            set([second, note]);
            return ok({ restoreMaterial: note });
          }
          default: {
            return undefined;
          }
        }
      },
    });
    const says = async (words: string) =>
      waitFor(() => {
        expect(said(words)).toBeTruthy();
      });
    fireEvent.click(await screen.findByRole('button', { name: 'Publish Week 1' }));
    await says('“Week 1” was published.');
    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish Week 1' }));
    await says('“Week 1” was unpublished.');
    press('Move Week 2 up');
    await says('“Week 2” is now number 1 of 2.');
    press('Delete Week 1');
    await answer('Delete Week 1?', 'Delete');
    await says('“Week 1” was deleted.');
    fireEvent.click(screen.getByRole('radio', { name: 'Deleted' }));
    expect(said('“Week 1” was deleted.')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Restore Week 1' }));
    await says('“Week 1” was restored.');
  });

  it('says nothing of a change that was refused', async () => {
    openTab('material', {
      state: { material: [note] },
      override: ({ operation }) => (operation === 'SetMaterialPublished' ? CONFLICT : undefined),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Publish Week 1' }));
    await screen.findByRole('alert');
    expect(said('“Week 1” was published.')).toBeNull();
  });
});

/** The answer to the first change is lost, and nothing can be asked until `up` is called. */
function lostOnce(operationName: string, asks: string, arrive: (change: (next: Partial<State>) => void) => void) {
  let isUp = true;
  let sent = 0;
  return {
    up: () => {
      isUp = true;
    },
    override: ({ operation }: Request, change: (next: Partial<State>) => void) => {
      if (operation === operationName) {
        sent += 1;
        if (sent > 1) return;
        arrive(change);
        isUp = false;
        return 'lost';
      }
      return operation === asks && !isUp ? 'lost' : undefined;
    },
  };
}

describe('A first try that arrived after all, when the form was changed since', () => {
  it('makes no second course, says so and leads to the first', async () => {
    const made: Course = { ...os, id: 'networks', name: 'Networks' };
    const lost = lostOnce('CreateCourse', 'ManagedCourses', (change) => {
      change({ courses: [os, made] });
    });
    const { operations } = draw(<CoursesPage />, { override: lost.override });
    await fill();
    press('Make the course');
    await screen.findByText(/We cannot tell yet/);
    lost.up();
    type('Course name', 'Networks A');
    press('Make the course');
    expect(await screen.findByText(/What you sent before did arrive/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the course that was made' }).getAttribute('href')).toBe(
      '/admin/courses/view?id=networks',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Course name').value).toBe('Networks A');
    expect(operations().filter((name) => name === 'CreateCourse')).toHaveLength(1);
    expect(at.push).not.toHaveBeenCalled();
  });

  it('makes no second note, and goes on as a change of the first', async () => {
    const lost = lostOnce('AddMaterial', 'CourseMaterial', (change) => {
      change({ material: [{ ...note, title: 'Threads', markdown: 'One' }] });
    });
    const { operations, variables } = openTab('material', {
      override: (request, change) =>
        request.operation === 'UpdateMaterial' ? ok({ updateMaterial: note }) : lost.override(request, change),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a note' }));
    await screen.findByLabelText('Title');
    type('Title', 'Threads');
    fireEvent.change(await textBox(), { target: { value: 'One' } });
    press('Add as a draft');
    await screen.findByText(/We cannot tell yet/);
    lost.up();
    fireEvent.change(await textBox(), { target: { value: 'One and two' } });
    press('Add as a draft');
    expect(await screen.findByText(/What you sent before did arrive/)).toBeTruthy();
    const box = await textBox();
    expect(box.value).toBe('One and two');
    press('Save');
    await waitFor(() => {
      expect(variables('UpdateMaterial')).toEqual([
        { input: { id: note.id, baseVersion: 3, markdown: 'One and two' } },
      ]);
    });
    expect(operations().filter((name) => name === 'AddMaterial')).toHaveLength(1);
  });
});

describe('Small ones', () => {
  it('takes “Saved” away as soon as something new is typed', async () => {
    openTab('details', {
      override: ({ operation }, change) => {
        if (operation !== 'UpdateSubject') return;
        change({ courses: [{ ...os, subject: { ...subject, short: 'CN' } }] });
        return ok({ updateSubject: { ...subject, short: 'CN' } });
      },
    });
    await screen.findByRole('button', { name: 'Save the subject' });
    type('Short code, such as OS', 'CN');
    press('Save the subject');
    expect(await screen.findByText('Saved')).toBeTruthy();
    type('Short code, such as OS', 'CNX');
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('keeps the chosen editor until the answer says they were added', async () => {
    const late = Promise.withResolvers<Reply>();
    openTab('people', {
      override: ({ operation }): Answer | undefined => (operation === 'SetCourseEditor' ? late.promise : undefined),
    });
    const picker = await screen.findByRole('combobox', { name: 'Person' });
    await waitFor(() => {
      expect(picker.hasAttribute('disabled')).toBe(false);
    });
    fireEvent.keyDown(picker, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: /Ben Shah/ }));
    press('Add editor');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(picker.textContent).toContain('Ben Shah');
    late.resolve(CONFLICT);
    await screen.findByRole('alert');
    expect(picker.textContent).toContain('Ben Shah');
  });

  it('says that there are more people than are offered', async () => {
    openTab('people', {
      override: ({ operation }) =>
        operation === 'People' ? ok({ people: { nodes: [personRow(ben)], total: 60, endCursor: 'next' } }) : undefined,
    });
    expect(await screen.findByText('Search to find people who are not in this list.')).toBeTruthy();
  });
});

describe('The Syllabus tab', () => {
  it('is marked, in words too, while something in it is unsaved or was refused', async () => {
    syllabus.hasTrouble = true;
    openTab('material');
    expect(await screen.findByRole('link', { name: 'Syllabus (has unsaved or refused changes)' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Material' })).toBeTruthy();
  });

  it('is not marked otherwise', async () => {
    openTab('material');
    expect(await screen.findByRole('link', { name: 'Syllabus' })).toBeTruthy();
  });
});
