import { z } from '@/shared/config/zod';

const problemSchema = z.object({
  code: z.string(),
  message: z.string(),
  requestId: z.string(),
  fields: z.array(z.object({ field: z.string(), rule: z.string() })).default([]),
});
type Problem = z.infer<typeof problemSchema>;

/** A request the API refused, or one that never reached it. Show a text chosen by `code`: `message` is for developers. */
export class ApiError extends Error {
  public override readonly name = 'ApiError';
  public readonly code: string;
  public readonly status: number | undefined;
  public readonly requestId: string;
  public readonly fields: Problem['fields'];
  /** Seconds, when a refusal says how long to wait before asking again. */
  public retryAfter: number | undefined;

  private constructor(problem: Problem, status: number | undefined, cause: unknown) {
    super(problem.message, { cause });
    this.code = problem.code;
    this.status = status;
    this.requestId = problem.requestId;
    this.fields = problem.fields;
  }

  public static from(cause: unknown, requestId: string, status?: number, body?: unknown): ApiError {
    const problem = problemSchema.safeParse(body);
    if (problem.success) return new ApiError(problem.data, status, cause);
    const code = status === undefined ? 'UNREACHABLE' : 'UNEXPECTED_ANSWER';
    return new ApiError({ code, message: 'No answer that could be read.', requestId, fields: [] }, status, cause);
  }

  /** The API sleeps when nobody uses it. Asking again is then the right thing to do. */
  public get isWorthRetrying(): boolean {
    return this.status === undefined || this.status === 429 || this.status >= 500;
  }
}
