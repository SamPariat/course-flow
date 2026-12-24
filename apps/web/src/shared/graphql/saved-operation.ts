import type { z } from '../config/zod';

/** A query or mutation the API knows by its hash. The type parameters say what it takes and answers. */
interface SavedOperation<Result, Variables> {
  readonly hash: string;
  readonly name: string;
  /** What the answer has to look like. */
  readonly answer: z.ZodType<Result>;
  /** Never set. It only carries the types. */
  types?(variables: Variables): Result;
}

export interface SavedQuery<Result, Variables> extends SavedOperation<Result, Variables> {
  /** The types of the schema the answer is made of. */
  readonly reads: readonly string[];
}

export interface SavedMutation<Result, Variables> extends SavedOperation<Result, Variables> {
  /** The types of the schema this can change. */
  readonly affects: readonly string[];
}
