/** A problem with one input, with a path that maps onto a form field. */
export interface IFieldProblem {
  /** Dotted path of the field, such as `email` or `proof`. */
  readonly path: string;
  /** Stable code, such as `string_too_short` or `extra_forbidden`. */
  readonly code: string;
  /** Values for the message, such as `{ min_length: 8 }`. */
  readonly params: Readonly<Record<string, string | number>>;
}

/** Everything an `ApiError` carries. */
export interface IApiErrorInit {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly status: number;
  /** Stable error code, never a sentence. */
  readonly code: string;
  /** Values for the message. */
  readonly params?: Readonly<Record<string, string | number>>;
  /** Field-level problems. */
  readonly fields?: readonly IFieldProblem[];
  /** Id the server gave the request, for support. */
  readonly requestId?: string | null;
  /** Seconds to wait before trying again (`Retry-After`). */
  readonly retryAfterSeconds?: number | null;
}

/** Code used when the server cannot be reached at all. */
export const NETWORK_ERROR_CODE = "network_error";
/** Code used when the server answers with something the app cannot read. */
export const UNEXPECTED_RESPONSE_CODE = "unexpected_response";
/** Code of a request the server (or the app, before sending) found invalid. */
export const VALIDATION_ERROR_CODE = "validation_error";

/** A failed request, as the server's error shape describes it. */
export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  public readonly status: number;
  /** Stable error code. */
  public readonly code: string;
  /** Values for the message. */
  public readonly params: Readonly<Record<string, string | number>>;
  /** Field-level problems. */
  public readonly fields: readonly IFieldProblem[];
  /** Id the server gave the request. */
  public readonly requestId: string | null;
  /** Seconds to wait before trying again, when the server said so. */
  public readonly retryAfterSeconds: number | null;

  /**
   * Creates the error. The message is the code: sentences are the UI's job (translated).
   *
   * @param init - Status, code and details.
   */
  public constructor(init: IApiErrorInit) {
    super(init.code);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.params = init.params ?? {};
    this.fields = init.fields ?? [];
    this.requestId = init.requestId ?? null;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }

  /**
   * Builds a validation error with the same shape the server uses, so the app's own checks and
   * the server's show up in forms the same way.
   *
   * @param fields - The invalid inputs.
   * @returns A 422 `validation_error`.
   */
  public static validation(fields: readonly IFieldProblem[]): ApiError {
    return new ApiError({ status: 422, code: VALIDATION_ERROR_CODE, fields });
  }

  /**
   * Narrows an unknown thrown value.
   *
   * @param value - Anything that was thrown.
   * @returns True when it is an `ApiError`.
   */
  public static is(value: unknown): value is ApiError {
    return value instanceof ApiError;
  }
}
