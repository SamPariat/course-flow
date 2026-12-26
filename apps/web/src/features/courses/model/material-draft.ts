import type { MaterialItemQuery, MaterialKind } from '@/shared/graphql/documents.gen';

export interface MaterialValues {
  readonly kind: MaterialKind;
  readonly title: string;
  readonly url: string;
  readonly markdown: string;
}

/** A note or a link that was being written. */
export interface MaterialDraft {
  /** What the form was opened as. */
  readonly kind: MaterialKind;
  readonly values: MaterialValues;
  /** The saved one the text is a change of, at the version it was typed over. A new one has none. */
  readonly base?: MaterialItemQuery['materialItem'] | undefined;
}
