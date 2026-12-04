import { describe, expect, it } from "vitest";
import {
  conversationReducer,
  formatSentAt,
  initialConversation,
  type ConversationState,
} from "./conversation";
import type { AnswerResult, ChatEvent } from "./events";

describe("conversationReducer", () => {
  it("adds the question with a pending answer and resets", () => {
    const sentAt = new Date(2026, 9, 28, 14, 31);
    const sent = conversationReducer(initialConversation, {
      type: "question-sent",
      id: "q1",
      text: "Qual o prazo?",
      sentAt,
      referenceDate: "2026-10-28",
    });
    expect(sent.entries).toEqual([
      {
        id: "q1",
        question: { text: "Qual o prazo?", sentAt, referenceDate: "2026-10-28" },
        answer: { status: "pending" },
      },
    ]);
    expect(conversationReducer(sent, { type: "reset" }).entries).toEqual([]);
  });
});

describe("formatSentAt", () => {
  it("says Hoje for the same day and uses the date otherwise", () => {
    const now = new Date(2026, 9, 28, 16, 0);
    expect(formatSentAt(new Date(2026, 9, 28, 14, 31), now)).toBe("Hoje, 14:31");
    expect(formatSentAt(new Date(2026, 9, 27, 9, 5), now)).toBe("27/10, 09:05");
  });
});

const result: AnswerResult = {
  status: "answered",
  text: "Cinco dias úteis.",
  sources: [],
  limitations: "",
  referenceDate: "2026-10-28",
  traceId: "t1",
  latencyMs: 10,
  cacheHit: false,
};

function started(): ConversationState {
  return conversationReducer(initialConversation, {
    type: "question-sent",
    id: "q1",
    text: "Qual o prazo?",
    sentAt: new Date(),
    referenceDate: "2026-10-28",
  });
}

function apply(state: ConversationState, ...events: ChatEvent[]): ConversationState {
  return events.reduce(
    (current, event) => conversationReducer(current, { type: "chat-event", id: "q1", event }),
    state,
  );
}

const answerOf = (state: ConversationState) => state.entries[0]!.answer;

describe("conversationReducer chat events", () => {
  it("keeps progress and trace id from status while pending", () => {
    expect(
      answerOf(apply(started(), { type: "status", message: "Buscando…", traceId: "t1" })),
    ).toEqual({
      status: "pending",
      message: "Buscando…",
      traceId: "t1",
    });
  });

  it("goes pending -> draft and appends deltas of the same attempt", () => {
    const state = apply(
      started(),
      { type: "status", traceId: "t1" },
      { type: "delta", text: "O prazo ", attempt: 0 },
      { type: "delta", text: "é cinco.", attempt: 0 },
    );
    expect(answerOf(state)).toEqual({
      status: "draft",
      text: "O prazo é cinco.",
      attempt: 0,
      traceId: "t1",
    });
  });

  it("resets the draft on a higher attempt and ignores a lower one", () => {
    const state = apply(
      started(),
      { type: "delta", text: "primeira", attempt: 0 },
      { type: "delta", text: "segunda", attempt: 1 },
      { type: "delta", text: "velha", attempt: 0 },
    );
    expect(answerOf(state)).toMatchObject({ status: "draft", text: "segunda", attempt: 1 });
  });

  it.each(["answered", "sources-kept", "escalated"] as const)("final maps to %s", (status) => {
    const state = apply(
      started(),
      { type: "delta", text: "rascunho", attempt: 0 },
      { type: "final", result: { ...result, status } },
    );
    expect(answerOf(state)).toEqual({ ...result, status });
  });

  it.each(["error", "interrupted", "invalid", "network"] as const)(
    "%s failure becomes incomplete and keeps the trace id",
    (reason) => {
      const state = apply(
        started(),
        { type: "status", traceId: "t1" },
        { type: "delta", text: "parcial", attempt: 0 },
        { type: "failed", reason, message: "msg" },
      );
      expect(answerOf(state)).toEqual({ status: "incomplete", message: "msg", traceId: "t1" });
    },
  );

  it("ignores events after the answer ended", () => {
    const state = apply(
      started(),
      { type: "final", result },
      { type: "delta", text: "tarde", attempt: 0 },
      { type: "failed", reason: "interrupted" },
    );
    expect(answerOf(state)).toEqual(result);
  });

  it("retry turns an incomplete answer back into pending, nothing else", () => {
    const failed = apply(started(), { type: "failed", reason: "interrupted" });
    const retried = conversationReducer(failed, { type: "retry-started", id: "q1" });
    expect(answerOf(retried)).toEqual({ status: "pending" });
    const answered = apply(started(), { type: "final", result });
    expect(conversationReducer(answered, { type: "retry-started", id: "q1" })).toEqual(answered);
  });
});
