import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import {
  FeatureFlagsDocument,
  RemoveFeatureFlagExceptionDocument,
  SetFeatureFlagDocument,
  SetFeatureFlagExceptionDocument,
} from '@/shared/graphql/documents.gen';

export class FeatureFlagRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  public list() {
    return this.#graphql.query(FeatureFlagsDocument, {});
  }

  public set() {
    return this.#graphql.mutation(SetFeatureFlagDocument);
  }

  public setException() {
    return this.#graphql.mutation(SetFeatureFlagExceptionDocument);
  }

  public removeException() {
    return this.#graphql.mutation(RemoveFeatureFlagExceptionDocument);
  }
}
