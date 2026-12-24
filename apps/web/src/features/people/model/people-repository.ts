import type { GraphQLQueryAdapter } from '@/shared/api/graphql-query-adapter';
import {
  CoursesDocument,
  CreateClassLinkDocument,
  CreateSignInLinkDocument,
  InvitePeopleDocument,
  InvitesDocument,
  PeopleDocument,
  PeopleUploadDocument,
  RemovePersonDocument,
  RestorePersonDocument,
  RevokeInviteDocument,
  SignOutPersonDocument,
  SuspendPersonDocument,
} from '@/shared/graphql/documents.gen';

const PAGE = 50;

/** The owner's side of people and invites. */
export class PeopleRepository {
  readonly #graphql: GraphQLQueryAdapter;

  public constructor(graphql: GraphQLQueryAdapter) {
    this.#graphql = graphql;
  }

  public courses() {
    return this.#graphql.query(CoursesDocument, {});
  }

  public list(search: string) {
    return this.#graphql.pages(
      PeopleDocument,
      (after) => ({ search: search === '' ? null : search, first: PAGE, after }),
      ({ people }) => people.endCursor,
    );
  }

  public invites() {
    return this.#graphql.query(InvitesDocument, {});
  }

  public preview(csv: string) {
    return this.#graphql.query(PeopleUploadDocument, { csv });
  }

  public invite() {
    return this.#graphql.mutation(InvitePeopleDocument);
  }

  public createClassLink() {
    return this.#graphql.mutation(CreateClassLinkDocument);
  }

  public revokeInvite() {
    return this.#graphql.mutation(RevokeInviteDocument);
  }

  public createSignInLink() {
    return this.#graphql.mutation(CreateSignInLinkDocument);
  }

  public suspend() {
    return this.#graphql.mutation(SuspendPersonDocument);
  }

  public restore() {
    return this.#graphql.mutation(RestorePersonDocument);
  }

  public signOut() {
    return this.#graphql.mutation(SignOutPersonDocument);
  }

  public remove() {
    return this.#graphql.mutation(RemovePersonDocument);
  }
}
