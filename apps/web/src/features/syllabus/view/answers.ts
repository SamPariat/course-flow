import type { Preview, Received, Subjects, Syllabus, Topic } from '../viewmodel/syllabus-types';

/** Whole answers of the API, for tests. */
export type { Syllabus } from '../viewmodel/syllabus-types';

export const subjects = (canEdit: boolean): Subjects => ({
  courses: [
    {
      id: 'os_2026',
      subject: { id: 'os', name: 'Operating Systems', short: 'OS', slot: 1, can: { editSyllabus: canEdit } },
    },
  ],
});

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

export const syllabus = (more: Partial<Syllabus> = {}): Syllabus => ({
  version: 3,
  kind: 'PASTED',
  label: null,
  fileName: null,
  code: 'CS301',
  rawText: 'Unit 1\nProcesses\nThreads',
  importedAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
  editedAfterImport: false,
  units: [
    {
      id: 'u1',
      label: 'Unit 1',
      title: 'Processes',
      hours: '8 hrs',
      flags: [],
      topics: [topic('t1', 'Process states'), topic('t2', 'Threads')],
    },
    { id: 'u2', label: 'Unit 2', title: 'Memory', hours: null, flags: [], topics: [topic('t3', 'Paging')] },
  ],
  repeats: [],
  ...more,
});

export const draft = (title: string): Preview => ({
  previewSyllabus: {
    mode: 'LINES',
    problem: null,
    splitFromParagraphs: false,
    units: [
      {
        label: 'Unit 1',
        title: '',
        hours: null,
        flags: [{ code: 'NO_UNIT_HEADINGS', text: null }],
        topics: [{ number: null, title, group: null, flags: [], subtopics: [] }],
      },
    ],
    skipped: [{ text: 'Text books', reason: 'NOT_CONTENT' }],
  },
});

export const received: Received = {
  id: 'os-doc',
  label: 'Course plan (image you sent)',
  fileName: 'os.png',
  receivedOn: '2026-12-19',
  format: 'IMAGE',
  code: 'CS301',
  method: 'Headings became units.',
  rawText: 'UNIT I Processes',
  readings: ['A book of the course'],
  units: draft('Scheduling').previewSyllabus.units,
};
