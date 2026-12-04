import { describe, expect, it } from "vitest";
import { conversationReducer, formatSentAt, initialConversation } from "./conversation";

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
