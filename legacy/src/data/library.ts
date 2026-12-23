import type { SubjectId } from '../types/models'

/*
 * LEGACY. The books, plan PDFs and syllabus readings the first version added on its own.
 * CourseFlow no longer adds resources automatically: this list is only used once, by the
 * schema-2 migration, to recognise and remove those entries (anything added by hand is kept).
 */

/**
 * The owner's own books for each subject (the PDFs they shared) and the read-and-try plans
 * made from them. Bibliographic details only: titles, editions and the owner's file names.
 * Each book is listed once. `covers` names the suggested readings in a received syllabus that
 * this entry stands in for (the same book in another edition or under another title, or for
 * Goodrich and Tamassia the authors' newer book); the description says what the syllabus lists.
 */
export interface LibraryEntry {
  subjectId: SubjectId
  title: string
  type: string
  description: string
  fileRef?: string
  covers?: Reading[]
}

/** A suggested reading in a received syllabus: its document and its place in that document's list. */
export interface Reading {
  docId: string
  index: number
}

export const readingKey = (r: Reading) => `${r.docId}#${r.index}`

/** Readings a syllabus repeats (the CN syllabus lists Stallings' Data and Computer Communication twice). */
export const REPEATED_READINGS: Reading[] = [{ docId: 'cn-img', index: 5 }]

const PLAN_NOTE = 'Every syllabus topic mapped to its sections, worked examples and exercises in these books.'

export const LIBRARY: LibraryEntry[] = [
  /* ------------------------------------------------------------------- OS */
  {
    subjectId: 'os',
    title: 'Operating System Concepts, 10th ed. (Silberschatz, Galvin, Gagne)',
    type: 'textbook',
    description: 'Main book in your three-book read-and-try plan. The syllabus lists the 8th edition.',
    fileRef: 'operating-system-concepts-10th-edition-by-abraham-silberschatz-and-peter-baer-galvin.pdf',
    covers: [{ docId: 'os-pdf', index: 0 }],
  },
  {
    subjectId: 'os',
    title: 'Modern Operating Systems, 4th ed. (Tanenbaum, Bos)',
    type: 'textbook',
    description: 'In your three-book read-and-try plan. The syllabus lists the 3rd edition.',
    fileRef: 'tanenbaum-modern-operating-systems-4th-edition.pdf',
    covers: [{ docId: 'os-pdf', index: 2 }],
  },
  {
    subjectId: 'os',
    title: 'Operating Systems: Internals and Design Principles, 6th ed. (Stallings)',
    type: 'textbook',
    description: 'In your three-book read-and-try plan. The syllabus lists the 8th edition.',
    fileRef: '1667720358Operating_systems_internals_and_design_principles_William_Stallings_z-lib.org.pdf',
    covers: [{ docId: 'os-pdf', index: 1 }],
  },
  {
    subjectId: 'os',
    title: 'Read-and-try plan: the OS syllabus in three books',
    type: 'pdf',
    description: `${PLAN_NOTE} Silberschatz 10th ed. is the main book; Tanenbaum and Stallings add to it.`,
    fileRef: 'OS_Three_Books_1_Syllabus_Plan.pdf',
  },
  {
    subjectId: 'os',
    title: 'Read-and-try plan: the three OS books in full',
    type: 'pdf',
    description: 'Every section of all three books, book by book, with its examples and exercises.',
    fileRef: 'OS_Three_Books_2_Full_Books_Plan.pdf',
  },

  /* ------------------------------------------------------------------- CN */
  {
    subjectId: 'cn',
    title: 'Data Communications and Networking, 4th ed. (Forouzan)',
    type: 'textbook',
    description: 'Main book in your three-book read-and-try plan, and the edition the syllabus lists.',
    fileRef: 'Data_Communications_and_Networking_By_Behrouz_A.Forouzan.pdf',
    covers: [{ docId: 'cn-img', index: 0 }],
  },
  {
    subjectId: 'cn',
    title: 'Computer Networks, 5th ed. (Tanenbaum, Wetherall)',
    type: 'textbook',
    description: 'In your three-book read-and-try plan. The syllabus lists the 4th edition.',
    fileRef: 'computer-networks-tanenbaum-5th-edition.pdf',
    covers: [{ docId: 'cn-img', index: 1 }],
  },
  {
    subjectId: 'cn',
    title: 'Computer Networking: A Top-Down Approach, 8th ed. (Kurose, Ross)',
    type: 'textbook',
    description: 'In your three-book read-and-try plan.',
    fileRef: 'computer-networking-8th-edition_compressed.pdf',
  },
  {
    subjectId: 'cn',
    title: 'Read-and-try plan: the CN syllabus in three books',
    type: 'pdf',
    description: `${PLAN_NOTE} Forouzan is the main book; Tanenbaum and Kurose add to it.`,
    fileRef: 'CN_Three_Books_1_Syllabus_Plan.pdf',
  },
  {
    subjectId: 'cn',
    title: 'Read-and-try plan: the three CN books in full',
    type: 'pdf',
    description: 'Every section of all three books, book by book, with its examples and exercises.',
    fileRef: 'CN_Three_Books_2_Full_Books_Plan.pdf',
  },

  /* ------------------------------------------------------------------ DAA */
  {
    subjectId: 'daa',
    title: 'Fundamentals of Computer Algorithms, 2nd ed. (Horowitz, Sahni, Rajasekaran)',
    type: 'textbook',
    description: 'Main book in your four-book read-and-try plan. The syllabus lists the same book under its other title, Computer Algorithms (Silicon Press).',
    fileRef: 'horowitz-and-sahani-fundamentals-of-computer-algorithms-2nd-edition.pdf',
    covers: [{ docId: 'daa-img', index: 1 }],
  },
  {
    subjectId: 'daa',
    title: 'Introduction to Algorithms, 3rd ed. (Cormen, Leiserson, Rivest, Stein)',
    type: 'textbook',
    description: 'In your four-book read-and-try plan. The syllabus lists the 4th edition.',
    fileRef: 'Cormen_Introduction_to_Algorithms.pdf',
    covers: [{ docId: 'daa-img', index: 0 }],
  },
  {
    subjectId: 'daa',
    title: 'Algorithm Design: Foundations, Analysis, and Internet Examples (Goodrich, Tamassia)',
    type: 'textbook',
    description: "In your four-book read-and-try plan. The syllabus lists the authors' newer book, Design and Analysis of Algorithms (Wiley, 2021).",
    fileRef: 'Michael_T__Goodrich__Roberto_Tamassia_Algorithm_Design__Foundations__Analysis__and_Internet_Examples__2001.pdf',
    covers: [{ docId: 'daa-img', index: 2 }],
  },
  {
    subjectId: 'daa',
    title: 'Algorithm Design (Kleinberg, Tardos)',
    type: 'textbook',
    description: 'In your four-book read-and-try plan, and listed in the syllabus.',
    fileRef: 'Algorithm_Design_by_Jon_Kleinberg__Eva_Tardos.pdf',
    covers: [{ docId: 'daa-img', index: 3 }],
  },
  {
    subjectId: 'daa',
    title: 'Read-and-try plan: the DAA syllabus in four books',
    type: 'pdf',
    description: `${PLAN_NOTE} Horowitz, Sahni and Rajasekaran is the main book; Cormen, Goodrich and Kleinberg add to it.`,
    fileRef: 'DAA_Four_Books_1_Syllabus_Plan.pdf',
  },
  {
    subjectId: 'daa',
    title: 'Read-and-try plan: the four DAA books in full',
    type: 'pdf',
    description: 'Every section of all four books, book by book, with its examples and exercises.',
    fileRef: 'DAA_Four_Books_2_Full_Books_Plan.pdf',
  },

  /* ------------------------------------------------------------------ ADC */
  {
    subjectId: 'adc',
    title: 'Modern Digital and Analog Communication Systems, 3rd ed. (Lathi)',
    type: 'textbook',
    description: 'Main book in your three-book read-and-try plan: it covers nearly every syllabus item.',
    fileRef: 'modern-digital-analog-communication-system-b_p-lathi-3e.pdf',
  },
  {
    subjectId: 'adc',
    title: 'Digital and Analog Communication Systems, 8th ed. (Couch)',
    type: 'textbook',
    description: 'In your three-book read-and-try plan.',
    fileRef: 'Digital_and_analog_communication_systems.pdf',
  },
  {
    subjectId: 'adc',
    title: 'Digital Communication Systems (Haykin)',
    type: 'textbook',
    description: 'In your three-book read-and-try plan.',
    fileRef: 'Digital-Communication-Systems-Simon-S.-Haykin.pdf',
  },
  {
    subjectId: 'adc',
    title: 'Read-and-try plan: the ADC syllabus in three books',
    type: 'pdf',
    description: `${PLAN_NOTE} Lathi is the main book; Couch and Haykin add to it.`,
    fileRef: 'ADC_Three_Books_1_Syllabus_Plan.pdf',
  },
  {
    subjectId: 'adc',
    title: 'Read-and-try plan: the three ADC books in full',
    type: 'pdf',
    description: 'Every section of all three books, book by book, with its examples and exercises.',
    fileRef: 'ADC_Three_Books_2_Full_Books_Plan.pdf',
  },
]
