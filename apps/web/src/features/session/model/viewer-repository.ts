import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import { UpdateProfileDocument, ViewerDocument } from '@/shared/graphql/documents.gen';

export class ViewerRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  public read() {
    return this.#graphql.query(ViewerDocument, {});
  }

  public updateProfile() {
    return this.#graphql.mutation(UpdateProfileDocument);
  }
}
