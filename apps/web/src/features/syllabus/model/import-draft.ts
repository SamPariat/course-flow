import type { SyllabusMode } from '@/shared/graphql/documents.gen';

/** A text for an import as it was left, unsent. It is kept by subject. */
export interface ImportDraft {
  readonly text: string;
  readonly label: string;
  readonly mode: SyllabusMode;
  readonly fileName: string | undefined;
}
