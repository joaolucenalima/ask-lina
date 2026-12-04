import { describe, expect, it } from "vitest";
import { finalPayload } from "@/test/sse";
import { ApiError } from "@/shared/api/api";
import { describeChatError, sourceFileName, toChatEvent } from "./stream";

const message = (event: string, data: unknown) => ({ event, data: JSON.stringify(data) });

describe("toChatEvent", () => {
  it("maps status and delta", () => {
    expect(
      toChatEvent(message("status", { stage: "started", message: "x", trace_id: "t" })),
    ).toEqual({
      type: "status",
      message: "x",
      traceId: "t",
    });
    expect(toChatEvent(message("delta", { text: "oi", attempt: 1 }))).toEqual({
      type: "delta",
      text: "oi",
      attempt: 1,
    });
  });

  it("accepts a saved user message as a terminal event", () => {
    expect(toChatEvent(message("message_saved", { ticket_id: "TCK-1" }))).toEqual({
      type: "message-saved",
      ticketId: "TCK-1",
    });
    expect(toChatEvent(message("message_saved", {}))).toEqual({
      type: "failed",
      reason: "invalid",
    });
  });

  it("maps a valid final: camelCase, citations become sources", () => {
    const event = toChatEvent(
      message("final", finalPayload({ action: "abstain_and_escalate", ticketId: "ESC-1" })),
    );
    expect(event).toEqual({
      type: "final",
      result: {
        status: "escalated",
        text: "O prazo é de cinco dias úteis.",
        sources: [
          {
            id: "regulamento@2.0#5.2",
            fileName: "regulamento-v2.md",
            docId: "regulamento",
            version: "2.0",
            item: "5.2",
            excerpt: "cinco dias úteis",
          },
        ],
        limitations: "A base não diz nada sobre feriados.",
        referenceDate: "2026-10-28",
        ticketId: "ESC-1",
        traceId: "trace-1",
        latencyMs: 1200,
        cacheHit: false,
      },
    });
  });

  it("fails closed on an invalid or non-JSON final", () => {
    const broken = { ...finalPayload(), answer: { action: "maybe" } };
    expect(toChatEvent(message("final", broken))).toEqual({ type: "failed", reason: "invalid" });
    expect(toChatEvent({ event: "final", data: "{nope" })).toEqual({
      type: "failed",
      reason: "invalid",
    });
  });

  it("maps error and drops unknown or malformed progress events", () => {
    expect(toChatEvent(message("error", { message: "falhou" }))).toEqual({
      type: "failed",
      reason: "error",
      message: "falhou",
    });
    expect(toChatEvent(message("delta", { text: 1 }))).toBeNull();
    expect(toChatEvent(message("passages", { passages: [] }))).toBeNull();
  });
});

describe("sourceFileName", () => {
  it.each([
    ["regulamento", "2.0", "regulamento-v2.md"],
    ["taxas", "1.0", "taxas-v1.md"],
    ["kyc", "1.0", "kyc-v1.md"],
    ["faq", "1.0", "faq-v1.md"],
  ])("%s %s", (docId, version, expected) => {
    expect(sourceFileName(docId, version)).toBe(expected);
  });
});

describe("describeChatError", () => {
  it("uses the detail, says how long to wait on 429 and ignores non-API errors", () => {
    expect(describeChatError(new ApiError(503, { detail: "A Lina não está disponível" }))).toBe(
      "A Lina não está disponível",
    );
    expect(describeChatError(new ApiError(429, { detail: "x" }, 7))).toBe(
      "Muitas perguntas em pouco tempo. Aguarde 7 segundos e tente de novo.",
    );
    expect(describeChatError(new TypeError("Failed to fetch"))).toBeUndefined();
  });
});
