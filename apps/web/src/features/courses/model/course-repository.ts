import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import {
  CourseEditorsDocument,
  CourseStudentsDocument,
  CreateCourseDocument,
  GiveCourseDocument,
  ManagedCoursesDocument,
  SetCourseEditorDocument,
  SubjectsDocument,
  TakeCourseDocument,
  UpdateCourseDocument,
  UpdateSubjectDocument,
} from '@/shared/graphql/documents.gen';

const PAGE = 50;

/** Courses, their subjects, and who has and edits them: Admin's side. */
export class CourseRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  public managed() {
    return this.#graphql.query(ManagedCoursesDocument, {});
  }

  public subjects() {
    return this.#graphql.query(SubjectsDocument, {});
  }

  public students(courseId: string, search: string) {
    return this.#graphql.pages(
      CourseStudentsDocument,
      (after) => ({ courseId, search: search === '' ? null : search, first: PAGE, after }),
      ({ courseStudents }) => courseStudents.endCursor,
    );
  }

  public editors(courseId: string) {
    return this.#graphql.query(CourseEditorsDocument, { courseId });
  }

  public create() {
    return this.#graphql.mutation(CreateCourseDocument);
  }

  public update() {
    return this.#graphql.mutation(UpdateCourseDocument);
  }

  public updateSubject() {
    return this.#graphql.mutation(UpdateSubjectDocument);
  }

  public give() {
    return this.#graphql.mutation(GiveCourseDocument);
  }

  public take() {
    return this.#graphql.mutation(TakeCourseDocument);
  }

  public setEditor() {
    return this.#graphql.mutation(SetCourseEditorDocument);
  }
}
