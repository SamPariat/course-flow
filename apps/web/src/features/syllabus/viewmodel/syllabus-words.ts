import { dateFormats } from '@/shared/config/date-format';

import { SyllabusAddresses } from '../model/syllabus-addresses';
import { SyllabusWords } from '../model/syllabus-words';

const words = new SyllabusWords();
const addresses = new SyllabusAddresses();

/** How the syllabus screens write names, counts, dates and addresses. */
export const syllabusWords = {
  jsonExample: SyllabusWords.jsonExample,
  maxCharacters: SyllabusWords.maxCharacters,
  counts: (units: Parameters<SyllabusWords['counts']>[0]) => words.counts(units),
  groupName: (group: string) => words.groupName(group),
  label: (topic: Parameters<SyllabusWords['label']>[0]) => words.label(topic),
  underHeading: (topic: Parameters<SyllabusWords['underHeading']>[0]) => words.underHeading(topic),
  byHeading: <Topic extends Parameters<SyllabusWords['underHeading']>[0]>(topics: readonly Topic[]) =>
    words.byHeading(topics),
  sourceName: (label: string) => words.sourceName(label),
  /** A day such as 2026-12-19, read as a day here and not as midnight in London. */
  day: (day: string) => dateFormats.day(`${day}T00:00:00`),
  dayAndTime: (iso: string) => dateFormats.dayAndTime(iso),
  back: (courseId: string | undefined) => addresses.back(courseId),
  importing: (href: string, choice?: Parameters<SyllabusAddresses['importing']>[1]) =>
    addresses.importing(href, choice),
};
