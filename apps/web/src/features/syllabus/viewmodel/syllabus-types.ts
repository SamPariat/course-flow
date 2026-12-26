import type {
  PreviewSyllabusQuery,
  ReceivedSyllabiQuery,
  SyllabusQuery,
  SyllabusSubjectsQuery,
} from '@/shared/graphql/documents.gen';

export type { ErrorCode } from '@/shared/api/problems';
export type Subjects = SyllabusSubjectsQuery;
export type Preview = PreviewSyllabusQuery;
export type Syllabus = NonNullable<SyllabusQuery['syllabus']>;
export type Unit = Syllabus['units'][number];
export type Topic = Unit['topics'][number];
export type Flag = Unit['flags'][number];
export type Draft = PreviewSyllabusQuery['previewSyllabus'];
export type DraftUnit = Draft['units'][number];
export type Received = ReceivedSyllabiQuery['receivedSyllabi'][number];
export type { SyllabusChangeInput as Change } from '@/shared/graphql/documents.gen';
