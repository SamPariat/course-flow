import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import { LibraryDocument, LibraryNoteDocument, SetMaterialStatusDocument } from '@/shared/graphql/documents.gen';

/** What the courses have published, and the person's progress with it. */
export class LibraryRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  public list() {
    return this.#graphql.query(LibraryDocument, {});
  }

  public note(id: string) {
    return this.#graphql.query(LibraryNoteDocument, { id });
  }

  /** Changes of one thing are sent one after the other, so that the last choice is the one that stays. */
  public setStatus(id: string) {
    return { ...this.#graphql.mutation(SetMaterialStatusDocument), scope: { id: `material-${id}` } };
  }
}
