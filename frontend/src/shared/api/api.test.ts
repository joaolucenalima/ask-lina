import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { frame, jsonResponse, sseResponse } from "@/test/sse";
import { ApiError, request, streamSse } from "./api";
import { SseParser, type SseMessage } from "./sse";

afterEach(() => vi.unstubAllGlobals());

async function collect(iterable: AsyncIterable<SseMessage>) {
  const messages: SseMessage[] = [];
  for await (const message of iterable) messages.push(message);
  return messages;
}

describe("SseParser", () => {
  it("parses events, defaults the name to message and joins multi-line data", () => {
    const parser = new SseParser();
    expect(parser.push("data: a\ndata: b\n\nevent: x\ndata: {}\n\n")).toEqual([
      { event: "message", data: "a\nb" },
      { event: "x", data: "{}" },
    ]);
  });

  it("handles an event split across chunks, even mid-line", () => {
    const parser = new SseParser();
    expect(parser.push("event: del")).toEqual([]);
    expect(parser.push('ta\ndata: {"te')).toEqual([]);
    expect(parser.push('xt":"oi"}\n')).toEqual([]);
    expect(parser.push("\n")).toEqual([{ event: "delta", data: '{"text":"oi"}' }]);
  });

  it("handles CRLF, including a CR and LF in different chunks", () => {
    const parser = new SseParser();
    expect(parser.push("event: a\r\ndata: 1\r")).toEqual([]);
    expect(parser.push("\n\r\n")).toEqual([{ event: "a", data: "1" }]);
  });

  it("ignores comments (pings) and events without data", () => {
    const parser = new SseParser();
    expect(parser.push(": ping\n\nevent: lonely\n\n: another\nevent: a\ndata: 1\n\n")).toEqual([
      { event: "a", data: "1" },
    ]);
  });

  it("strips one leading space after the colon only", () => {
    const parser = new SseParser();
    expect(parser.push("data:  two\n\ndata:none\n\n")).toEqual([
      { event: "message", data: " two" },
      { event: "message", data: "none" },
    ]);
  });
});

describe("streamSse", () => {
  it("posts JSON and yields events split across chunks", async () => {
    const whole = frame("delta", { text: "olá", attempt: 0 }) + frame("final", { ok: true });
    const fetchMock = vi.fn().mockResolvedValue(sseResponse([whole.slice(0, 17), whole.slice(17)]));
    vi.stubGlobal("fetch", fetchMock);

    const messages = await collect(streamSse("/api/chat", { question: "q" }));

    expect(messages.map((message) => message.event)).toEqual(["delta", "final"]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/chat");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"question":"q"}');
  });

  it("decodes multi-byte characters cut between chunks", async () => {
    const bytes = new TextEncoder().encode(frame("delta", { text: "ção" }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const cut = bytes.indexOf(0xc3) + 1; // middle of "ç"
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
        ),
    );
    const [message] = await collect(streamSse("/api/chat", {}));
    expect(JSON.parse(message!.data)).toEqual({ text: "ção" });
  });

  it("throws ApiError with detail and Retry-After before the stream", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { detail: "Muitas perguntas" },
            { status: 429, headers: { "Retry-After": "7" } },
          ),
        ),
    );
    const error = await collect(streamSse("/api/chat", {})).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, retryAfter: 7, detail: "Muitas perguntas" });
  });

  it("rejects a 200 that is not an event stream", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({})));
    await expect(collect(streamSse("/api/chat", {}))).rejects.toBeInstanceOf(ApiError);
  });

  it("stops with the abort signal", async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        const stream = new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode(frame("status", { stage: "started" })));
            init.signal?.addEventListener("abort", () => c.error(init.signal?.reason));
          },
        });
        return Promise.resolve(
          new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
        );
      }),
    );
    const seen: string[] = [];
    const run = (async () => {
      for await (const message of streamSse("/api/chat", {}, { signal: controller.signal })) {
        seen.push(message.event);
        controller.abort();
      }
    })();
    await expect(run).rejects.toBeDefined();
    expect(seen).toEqual(["status"]);
  });
});

describe("request", () => {
  const schema = z.object({ ok: z.boolean() });

  it("validates the JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: true })));
    await expect(request("/x", { schema })).resolves.toEqual({ ok: true });
  });

  it("throws ApiError on a bad status and on a wrong shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ detail: "não" }, { status: 404 })),
    );
    await expect(request("/x", { schema })).rejects.toMatchObject({ status: 404, detail: "não" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: "yes" })));
    await expect(request("/x", { schema })).rejects.toMatchObject({ status: 0 });
  });
});
