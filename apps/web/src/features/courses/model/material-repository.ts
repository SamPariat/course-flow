import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import {
  AddMaterialDocument,
  CourseMaterialDocument,
  DeleteMaterialDocument,
  MaterialItemDocument,
  MoveMaterialDocument,
  RestoreMaterialDocument,
  SetMaterialPublishedDocument,
  UpdateMaterialDocument,
} from '@/shared/graphql/documents.gen';

/** The notes and links of a course, for whoever may edit them. */
export class MaterialRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  public list(courseId: string, isDeleted: boolean) {
    return this.#graphql.query(CourseMaterialDocument, { courseId, deleted: isDeleted });
  }

  /** One of them with its text. */
  public item(id: string) {
    return this.#graphql.query(MaterialItemDocument, { id });
  }

  public add() {
    return this.#graphql.mutation(AddMaterialDocument);
  }

  public update() {
    return this.#graphql.mutation(UpdateMaterialDocument);
  }

  public setPublished() {
    return this.#graphql.mutation(SetMaterialPublishedDocument);
  }

  public move() {
    return this.#graphql.mutation(MoveMaterialDocument);
  }

  public remove() {
    return this.#graphql.mutation(DeleteMaterialDocument);
  }

  public restore() {
    return this.#graphql.mutation(RestoreMaterialDocument);
  }
}
