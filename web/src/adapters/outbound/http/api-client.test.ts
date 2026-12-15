import { describe, expect, it } from "vitest";

import { ApiError } from "../../../domain/errors/api-error";
import { ApiClient, type TFetch } from "./api-client";
import { asRecord, readString } from "./decode";

interface ISeenCall {
  readonly url: string;
  readonly init: RequestInit;
}

/** A client with the calls its fake `fetch` saw. */
interface IClientRig {
  readonly client: ApiClient;
  readonly calls: ISeenCall[];
}

/**
 * Builds a client whose `fetch` answers from a function and records what it was asked.
 *
 * @param answer - Makes the response, or throws to simulate a network failure.
 * @returns The client and the recorded calls.
 */
function clientWith(answer: () => Response): IClientRig {
  const calls: ISeenCall[] = [];
  const fetchFn: TFetch = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    try {
      return Promise.resolve(answer());
    } catch (error: unknown) {
      return Promise.reject(error instanceof Error ? error : new Error("failed"));
    }
  };
  return { client: new ApiClient(fetchFn), calls };
}

const readName = (raw: unknown): string => readString(asRecord(raw, "x"), "name");

describe("ApiClient", (): void => {
  it("sends the session cookie, asks for no caching and decodes the body", async (): Promise<void> => {
    const { client, calls } = clientWith((): Response => Response.json({ name: "Ada" }));
    expect(await client.get("/auth/me", readName)).toBe("Ada");
    expect(calls[0]?.url).toBe("/api/v1/auth/me");
    expect(calls[0]?.init.credentials).toBe("include");
    expect(calls[0]?.init.cache).toBe("no-store");
  });

  it("leaves null query values out and sends JSON bodies as JSON", async (): Promise<void> => {
    const { client, calls } = clientWith((): Response => new Response(null, { status: 204 }));
    await client.get("/admin/users", (): void => undefined, {
      status: null,
      cursor: "abc",
      limit: 5,
    });
    await client.send("POST", "/auth/sign-in", { email: "a@b.c" }, (): void => undefined);
    expect(calls[0]?.url).toBe("/api/v1/admin/users?cursor=abc&limit=5");
    expect(calls[1]?.init.body).toBe('{"email":"a@b.c"}');
  });

  it("reads the error shape into an ApiError", async (): Promise<void> => {
    const body = {
      error: {
        code: "validation_error",
        params: {},
        fields: [{ path: "email", code: "value_error", params: { min_length: 3 } }],
      },
      request_id: "req-1",
    };
    const { client } = clientWith((): Response => Response.json(body, { status: 422 }));
    const error: unknown = await client
      .get("/x", readName)
      .catch((caught: unknown): unknown => caught);
    expect(ApiError.is(error)).toBe(true);
    if (ApiError.is(error)) {
      expect(error.status).toBe(422);
      expect(error.code).toBe("validation_error");
      expect(error.requestId).toBe("req-1");
      expect(error.fields).toEqual([
        { path: "email", code: "value_error", params: { min_length: 3 } },
      ]);
    }
  });

  it("honours Retry-After on a 429", async (): Promise<void> => {
    const body = { error: { code: "login_rate_limited", params: {}, fields: [] }, request_id: "r" };
    const { client } = clientWith((): Response =>
      Response.json(body, { status: 429, headers: { "Retry-After": "42" } }),
    );
    const error: unknown = await client
      .get("/x", readName)
      .catch((caught: unknown): unknown => caught);
    expect(ApiError.is(error) ? error.retryAfterSeconds : null).toBe(42);
  });

  it("falls back to retry_after_seconds in the params", async (): Promise<void> => {
    const body = {
      error: { code: "rate_limited", params: { retry_after_seconds: 7 }, fields: [] },
      request_id: "r",
    };
    const { client } = clientWith((): Response => Response.json(body, { status: 429 }));
    const error: unknown = await client
      .get("/x", readName)
      .catch((caught: unknown): unknown => caught);
    expect(ApiError.is(error) ? error.retryAfterSeconds : null).toBe(7);
  });

  it("reports a network failure as network_error with status 0", async (): Promise<void> => {
    const { client } = clientWith((): Response => {
      throw new TypeError("offline");
    });
    const error: unknown = await client
      .get("/x", readName)
      .catch((caught: unknown): unknown => caught);
    expect(ApiError.is(error) ? [error.status, error.code] : null).toEqual([0, "network_error"]);
  });

  it("reports a body that is not the error shape as unexpected_response", async (): Promise<void> => {
    const { client } = clientWith((): Response => new Response("<html>", { status: 502 }));
    const error: unknown = await client
      .get("/x", readName)
      .catch((caught: unknown): unknown => caught);
    expect(ApiError.is(error) ? [error.status, error.code] : null).toEqual([
      502,
      "unexpected_response",
    ]);
  });

  it("rejects an answer that does not have the expected shape", async (): Promise<void> => {
    const { client } = clientWith((): Response => Response.json({ nope: 1 }));
    const error: unknown = await client
      .get("/x", readName)
      .catch((caught: unknown): unknown => caught);
    expect(ApiError.is(error) ? error.code : null).toBe("unexpected_response");
  });

  it("gives same-origin URLs for images", (): void => {
    const { client } = clientWith((): Response => new Response(null));
    expect(client.url("/admin/access-requests/3/proof")).toBe(
      "/api/v1/admin/access-requests/3/proof",
    );
  });
});
