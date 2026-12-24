import { z } from '@/shared/config/zod';

import type { Subject } from './subject';

const topic = z.object({
  id: z.string(),
  number: z.string().optional(),
  /** A heading the syllabus puts over some of its topics. */
  group: z.string().optional(),
  title: z.string(),
  subtopics: z.array(z.object({ id: z.string(), title: z.string() })),
});

const unit = z.object({ id: z.string(), label: z.string(), title: z.string(), topics: z.array(topic) });

const entry = z.object({
  id: z.string().regex(/^[\w-]+$/u),
  subjectId: z.string(),
  label: z.string(),
  units: z.array(unit),
  readings: z.array(z.string()),
});

/** A syllabus as `syllabi.json` has it, with its subject joined to it. */
export class Syllabus {
  public static readonly schema = entry;

  public readonly id: string;
  public readonly label: string;
  public readonly units: z.infer<typeof unit>[];
  public readonly readings: string[];

  public readonly subject: Subject;

  public constructor(read: z.infer<typeof entry>, subject: Subject) {
    this.subject = subject;
    this.id = read.id;
    this.label = read.label;
    this.units = read.units;
    this.readings = read.readings;
  }

  public get topicCount(): number {
    return this.units.reduce((total, { topics }) => total + topics.length, 0);
  }
}
