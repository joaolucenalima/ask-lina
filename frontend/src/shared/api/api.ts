import type { z } from "zod";
import { env } from "@/shared/config/env";
import { SseParser, type SseMessage } from "./sse";

/** HTTP failure (or an unusable response). `status` is 0 when the body did not match the schema. */
class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  /** Seconds from the `Retry-After` header (429), when present. */
  readonly retryAfter?: number;

  constructor(status: number, body: unknown, retryAfter?: number) {
    super(`API error ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
    this.retryAfter = retryAfter;
  }

  /** The backend's `{detail}` message when it is a plain string. */
  get detail(): string | undefined {
    const body = this.body;
    if (typeof body === "object" && body !== null && "detail" in body) {
      return typeof body.detail === "string" ? body.detail : undefined;
    }
    return undefined;
  }
}

function url(path: string): string {
  return `${env.VITE_API_URL}${path}`;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function toError(response: Response): Promise<ApiError> {
  const header = Number(response.headers.get("Retry-After"));
  const retryAfter = Number.isFinite(header) && header > 0 ? header : undefined;
  return new ApiError(response.status, await readBody(response), retryAfter);
}

/** GET `path`, validate the JSON with `schema`. Throws `ApiError` (status 0 when the shape is wrong). */
async function request<T extends z.ZodType>(
  path: string,
  { schema, signal }: { schema: T; signal?: AbortSignal },
): Promise<z.output<T>> {
  const response = await fetch(url(path), {
    credentials: "include",
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw await toError(response);
  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) throw new ApiError(0, parsed.error.message);
  return parsed.data;
}

/**
 * POST `body` as JSON and yield the Server-Sent Events of the response. HTTP errors that come
 * before the stream (413, 422, 429, 503) are thrown as `ApiError` on the first iteration. The
 * iteration ends when the server closes the stream; aborting `signal` rejects it.
 */
async function* streamSse(
  path: string,
  body: unknown,
  { signal }: { signal?: AbortSignal } = {},
): AsyncGenerator<SseMessage> {
  const response = await fetch(url(path), {
    method: "POST",
    credentials: "include",
    signal,
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await toError(response);
  if (!response.headers.get("Content-Type")?.includes("text/event-stream") || !response.body) {
    throw new ApiError(0, "Unexpected response type");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield* parser.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    // Also runs when the consumer stops early: release the connection.
    await reader.cancel().catch(() => {});
  }
}

export { ApiError, request, streamSse };
