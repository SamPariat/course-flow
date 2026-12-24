import { z } from '@/shared/config/zod';

import type { Lecture } from './lecture';
import type { Subject } from './subject';

const entry = z.object({
  id: z.string().regex(/^[\w-]+$/u),
  position: z.number().int(),
  subjectKey: z.string(),
  name: z.string(),
  source: z.string(),
  url: z.url({ protocol: /^https$/u }).nullable(),
  lectures: z.number().int(),
  hours: z.number(),
  homework: z.object({ books: z.string() }).nullable(),
});

/** A course as `courses.json` has it, with its subject and lectures joined to it from the other files. */
export class Course {
  public static readonly schema = entry;

  public readonly id: string;
  public readonly position: number;
  public readonly name: string;
  public readonly source: string;
  public readonly url: string | undefined;
  public readonly lectureCount: number;
  public readonly hours: number;
  /** The books its homework is set from. */
  public readonly books: string | undefined;
  public readonly subject: Subject;
  public readonly lectures: readonly Lecture[];

  public constructor(read: z.infer<typeof entry>, subject: Subject, lectures: readonly Lecture[]) {
    this.id = read.id;
    this.position = read.position;
    this.name = read.name;
    this.source = read.source;
    this.url = read.url ?? undefined;
    this.lectureCount = read.lectures;
    this.hours = read.hours;
    this.books = read.homework?.books;
    this.subject = subject;
    this.lectures = lectures;
  }
}
