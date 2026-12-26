/** A change made to a row of material. */
export type MaterialChange =
  | { readonly what: 'deleted' | 'published' | 'restored' | 'unpublished'; readonly title: string }
  /** Where it now is, which also tells one move from the next. */
  | { readonly what: 'moved'; readonly title: string; readonly place: number; readonly count: number };
