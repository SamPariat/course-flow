import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import {
  ChangeSyllabusDocument,
  ImportSyllabusDocument,
  MergeRepeatedTopicsDocument,
  PreviewSyllabusDocument,
  type PreviewSyllabusQueryVariables,
  ReceivedSyllabiDocument,
  RemoveSyllabusDocument,
  SyllabusDocument,
  SyllabusSubjectsDocument,
  UndoMergeDocument,
} from '@/shared/graphql/documents.gen';

/** A subject's syllabus: reading it and changing it. */
export class SyllabusRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  /** The subjects of the courses this person may see, with what they may do to them. */
  public subjects() {
    return this.#graphql.query(SyllabusSubjectsDocument, {});
  }

  public read(subjectId: string) {
    return this.#graphql.query(SyllabusDocument, { subjectId });
  }

  public received(subjectId: string) {
    return this.#graphql.query(ReceivedSyllabiDocument, { subjectId });
  }

  /** The text is part of the key, so an answer is dropped as soon as nothing shows it. */
  public preview(variables: PreviewSyllabusQueryVariables) {
    return { ...this.#graphql.query(PreviewSyllabusDocument, variables), gcTime: 0 };
  }

  public importText() {
    return { ...this.#graphql.mutation(ImportSyllabusDocument), gcTime: 0 };
  }

  public remove() {
    return this.#graphql.mutation(RemoveSyllabusDocument);
  }

  /** The answer is the whole syllabus, so it is not read again after each change. */
  public change() {
    return this.#graphql.mutation(ChangeSyllabusDocument, ({ changeSyllabus }, { subjectId }, cache) => {
      cache.put(this.read(subjectId), (old) =>
        (old?.syllabus?.version ?? 0) > changeSyllabus.version ? old : { syllabus: changeSyllabus },
      );
    });
  }

  public merge() {
    return this.#graphql.mutation(MergeRepeatedTopicsDocument);
  }

  public undoMerge() {
    return this.#graphql.mutation(UndoMergeDocument);
  }
}
