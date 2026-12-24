import { z } from '@/shared/config/zod';
import type { SavedMutation, SavedQuery } from '@/shared/graphql/saved-operation';

import type { ApiCall, ApiCaller } from './api-caller';
import { ApiError } from './api-error';

const URL_PATH = '/api/graphql';

type Operation<Result, Variables> = SavedMutation<Result, Variables> | SavedQuery<Result, Variables>;

/** Sends saved operations: the hash and the variables, never the text. */
export class GraphQLClient {
  public static readonly schema = z.object({
    data: z.record(z.string(), z.unknown()).nullish(),
    errors: z
      .array(
        z.object({
          message: z.string(),
          extensions: z
            .object({
              code: z.string().default('INTERNAL'),
              fields: z.array(z.object({ field: z.string(), rule: z.string() })).optional(),
            })
            .prefault({}),
        }),
      )
      .min(1)
      .optional(),
  });

  readonly #api: ApiCaller;

  public constructor(api: ApiCaller) {
    this.#api = api;
  }

  public async query<Result, Variables>(
    operation: SavedQuery<Result, Variables>,
    variables: Variables,
    signal?: AbortSignal,
  ): Promise<Result> {
    return this.#api.call({ ...this.#call(operation, variables), signal });
  }

  public async mutate<Result, Variables>(
    operation: SavedMutation<Result, Variables>,
    variables: Variables,
  ): Promise<Result> {
    return this.#api.call({ ...this.#call(operation, variables), isChange: true });
  }

  #call<Result, Variables>(operation: Operation<Result, Variables>, variables: Variables): ApiCall<Result> {
    return {
      method: 'post',
      url: URL_PATH,
      isPrivate: true,
      body: {
        extensions: { persistedQuery: { version: 1, sha256Hash: operation.hash } },
        variables,
        operationName: operation.name,
      },
      read: (body, requestId) => {
        const answer = GraphQLClient.schema.parse(body);
        const problem = this.#problemOf(body, requestId);
        if (problem !== undefined) throw ApiError.from(undefined, requestId, 200, problem);
        return operation.answer.parse(answer.data);
      },
      problemOf: (body, requestId) => this.#problemOf(body, requestId),
    };
  }

  #problemOf(body: unknown, requestId: string): object | undefined {
    const answer = GraphQLClient.schema.safeParse(body);
    const error = answer.data?.errors?.[0];
    if (error === undefined) return undefined;
    const { code, fields } = error.extensions;
    return { code, message: error.message, requestId, fields };
  }
}
