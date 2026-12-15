import {
  ApiError,
  type IFieldProblem,
  NETWORK_ERROR_CODE,
  UNEXPECTED_RESPONSE_CODE,
} from "../../../domain/errors/api-error";
import { asRecord, isRecord, readArray, readString, type TDecoder, type TRecord } from "./decode";

/** The `fetch` function, injectable so tests never touch the network. */
export type TFetch = (input: string, init: RequestInit) => Promise<Response>;

/** A value that can be sent as JSON in a flat body. */
export type TJsonScalar = string | number | boolean | null;

/** A JSON request body: every field is a plain value. */
export type TJsonBody = Readonly<Record<string, TJsonScalar>>;

/** Query parameters; null and undefined values are left out. */
export type TQuery = Readonly<Record<string, string | number | null | undefined>>;

/** What gateways need from the HTTP layer. */
export interface IApiClient {
  /**
   * Sends a GET.
   *
   * @param path - Path under the API base.
   * @param decode - Reads the body.
   * @param query - Query parameters.
   * @returns The decoded body.
   */
  get<TValue>(path: string, decode: TDecoder<TValue>, query?: TQuery): Promise<TValue>;

  /**
   * Sends a request with a JSON body (or none).
   *
   * @param method - POST, PUT, PATCH or DELETE.
   * @param path - Path under the API base.
   * @param body - JSON body, or null for none.
   * @param decode - Reads the answer.
   * @returns The decoded answer.
   */
  send<TValue>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body: TJsonBody | null,
    decode: TDecoder<TValue>,
  ): Promise<TValue>;

  /**
   * Sends a multipart form (the browser sets the boundary).
   *
   * @param path - Path under the API base.
   * @param form - The form.
   * @param decode - Reads the answer.
   * @returns The decoded answer.
   */
  postForm<TValue>(path: string, form: FormData, decode: TDecoder<TValue>): Promise<TValue>;

  /**
   * Gives the same-origin URL of a path, for `<img src>`.
   *
   * @param path - Path under the API base.
   * @returns The URL.
   */
  url(path: string): string;
}

/** Base path of the API; same origin as the page, so the session cookie goes along. */
export const API_BASE = "/api/v1";

/**
 * Reads the values of a `params` object, keeping only strings and numbers.
 *
 * @param raw - The `params` of an error.
 * @returns The usable values.
 */
function readParams(raw: unknown): Readonly<Record<string, string | number>> {
  const result: Record<string, string | number> = {};
  if (isRecord(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === "string" || typeof value === "number") {
        result[key] = value;
      }
    }
  }
  return result;
}

/**
 * Reads the `fields` of an error body.
 *
 * @param raw - The `fields` array.
 * @returns One problem per entry.
 */
function readFields(raw: TRecord): readonly IFieldProblem[] {
  if (!Array.isArray(raw["fields"])) {
    return [];
  }
  return readArray(raw, "fields", (item: unknown): IFieldProblem => {
    const entry = asRecord(item, "field");
    return {
      path: readString(entry, "path"),
      code: readString(entry, "code"),
      params: readParams(entry["params"]),
    };
  });
}

/**
 * Parses the `Retry-After` header (seconds).
 *
 * @param header - Header value, or null.
 * @returns Whole seconds, or null when absent or not a number.
 */
function parseRetryAfter(header: string | null): number | null {
  if (header === null) {
    return null;
  }
  const seconds = Number.parseInt(header, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * Turns a failed response into an `ApiError`, reading the server's error shape
 * `{ error: { code, params, fields }, request_id }`.
 *
 * @param response - The failed response.
 * @returns The error; `unexpected_response` when the body is not the error shape.
 */
async function toApiError(response: Response): Promise<ApiError> {
  const retryHeader = parseRetryAfter(response.headers.get("Retry-After"));
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (isRecord(body) && isRecord(body["error"]) && typeof body["error"]["code"] === "string") {
    const error: TRecord = body["error"];
    const params = readParams(error["params"]);
    const fromParams = params["retry_after_seconds"];
    return new ApiError({
      status: response.status,
      code: readString(error, "code"),
      params,
      fields: readFields(error),
      requestId: typeof body["request_id"] === "string" ? body["request_id"] : null,
      retryAfterSeconds: retryHeader ?? (typeof fromParams === "number" ? fromParams : null),
    });
  }
  return new ApiError({
    status: response.status,
    code: UNEXPECTED_RESPONSE_CODE,
    retryAfterSeconds: retryHeader,
  });
}

/**
 * Facade over `fetch` for the backend API. It always sends the session cookie, never reads or
 * stores it, asks for no caching, and turns every failure into an `ApiError`.
 */
export class ApiClient implements IApiClient {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param fetchFn - The fetch function to use.
   */
  public constructor(private readonly fetchFn: TFetch) {}

  /**
   * Implements `IApiClient.get` against the backend API.
   *
   * @param path - Path under the API base.
   * @param decode - Reads the answer body.
   * @param query - Query parameters.
   * @returns The result.
   */
  public async get<TValue>(
    path: string,
    decode: TDecoder<TValue>,
    query: TQuery = {},
  ): Promise<TValue> {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== null && value !== undefined) {
        search.set(key, String(value));
      }
    }
    const suffix = search.size > 0 ? `?${search.toString()}` : "";
    return this.run(`${this.url(path)}${suffix}`, { method: "GET" }, decode);
  }

  /**
   * Implements `IApiClient.send` against the backend API.
   *
   * @param method - HTTP method.
   * @param path - Path under the API base.
   * @param body - JSON body, or null for none.
   * @param decode - Reads the answer body.
   * @returns The result.
   */
  public async send<TValue>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body: TJsonBody | null,
    decode: TDecoder<TValue>,
  ): Promise<TValue> {
    const init: RequestInit =
      body === null
        ? { method }
        : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return this.run(this.url(path), init, decode);
  }

  /**
   * Implements `IApiClient.postForm` against the backend API.
   *
   * @param path - Path under the API base.
   * @param form - The form to send.
   * @param decode - Reads the answer body.
   * @returns The result.
   */
  public async postForm<TValue>(
    path: string,
    form: FormData,
    decode: TDecoder<TValue>,
  ): Promise<TValue> {
    return this.run(this.url(path), { method: "POST", body: form }, decode);
  }

  /**
   * Implements `IApiClient.url` against the backend API.
   *
   * @param path - Path under the API base.
   * @returns The result.
   */
  public url(path: string): string {
    return `${API_BASE}${path}`;
  }

  private async run<TValue>(
    url: string,
    init: RequestInit,
    decode: TDecoder<TValue>,
  ): Promise<TValue> {
    let response: Response;
    try {
      response = await this.fetchFn(url, { ...init, credentials: "include", cache: "no-store" });
    } catch {
      throw new ApiError({ status: 0, code: NETWORK_ERROR_CODE });
    }
    if (!response.ok) {
      throw await toApiError(response);
    }
    if (response.status === 204) {
      return decode(undefined);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ApiError({ status: response.status, code: UNEXPECTED_RESPONSE_CODE });
    }
    return decode(body);
  }
}
