import { ApiError } from './api-error';
import { Problems } from './problems';

/** After these, the change may have been made. Every other code is a clear refusal: nothing changed. */
const OPEN = new Set(['INTERNAL', 'UNAVAILABLE', 'UNREACHABLE', 'UNEXPECTED_ANSWER', 'UNKNOWN']);

/**
 * Whether a GraphQL change may have happened although nothing says so. GraphQL refuses with status 200, so the status
 * says nothing here, unlike for REST.
 */
export class LostAnswer {
  readonly #error: unknown;

  public constructor(error: unknown) {
    this.#error = error;
  }

  public get isPossible(): boolean {
    return this.#error instanceof ApiError && OPEN.has(Problems.codeOf(this.#error));
  }
}
