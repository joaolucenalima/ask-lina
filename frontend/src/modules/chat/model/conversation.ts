import type { AnswerResult, ChatEvent } from "./events";

/**
 * State of Lina's answer to one question. `pending` until the first delta or the final; `draft`
 * while the text streams (only a draft: the final replaces it); `answered`, `sources-kept` and
 * `escalated` carry the validated answer; `incomplete` when the stream failed.
 */
type AnswerState =
  | { status: "pending"; message?: string; traceId?: string }
  | { status: "draft"; text: string; attempt: number; traceId?: string }
  | AnswerResult
  | { status: "saved"; ticketId?: string }
  | { status: "incomplete"; message?: string; traceId?: string };

type ConversationEntry = {
  id: string;
  /** `referenceDate` is the ISO date (`yyyy-mm-dd`) the question was sent with. */
  question: { text: string; sentAt: Date; referenceDate: string };
  answer: AnswerState;
};

type ConversationState = { entries: ConversationEntry[] };

type ConversationAction =
  | { type: "question-sent"; id: string; text: string; sentAt: Date; referenceDate: string }
  /** "Tentar de novo": the same question is sent again as a new request. */
  | { type: "retry-started"; id: string }
  | { type: "chat-event"; id: string; event: ChatEvent }
  | { type: "reset" };

const initialConversation: ConversationState = { entries: [] };

/** True while the answer is still being produced. */
function isInFlight(answer: AnswerState): boolean {
  return answer.status === "pending" || answer.status === "draft";
}

function reduceAnswer(answer: AnswerState, event: ChatEvent): AnswerState {
  // Anything that arrives after the answer ended (a late delta, say) is ignored.
  if (answer.status !== "pending" && answer.status !== "draft") return answer;
  const traceId = answer.traceId;
  switch (event.type) {
    case "status":
      return answer.status === "pending"
        ? {
            ...answer,
            message: event.message ?? answer.message,
            traceId: event.traceId ?? traceId,
          }
        : { ...answer, traceId: event.traceId ?? traceId };
    case "delta": {
      if (answer.status === "draft") {
        if (event.attempt < answer.attempt) return answer;
        const text = event.attempt > answer.attempt ? event.text : answer.text + event.text;
        return { status: "draft", text, attempt: event.attempt, traceId };
      }
      return { status: "draft", text: event.text, attempt: event.attempt, traceId };
    }
    case "message-saved":
      return { status: "saved", ticketId: event.ticketId };
    case "final":
      return event.result;
    case "failed":
      return { status: "incomplete", message: event.message, traceId };
  }
}

function conversationReducer(
  state: ConversationState,
  action: ConversationAction,
): ConversationState {
  switch (action.type) {
    case "question-sent":
      return {
        entries: [
          ...state.entries,
          {
            id: action.id,
            question: {
              text: action.text,
              sentAt: action.sentAt,
              referenceDate: action.referenceDate,
            },
            answer: { status: "pending" },
          },
        ],
      };
    case "retry-started":
      return {
        entries: state.entries.map((entry) =>
          entry.id === action.id && entry.answer.status === "incomplete"
            ? { ...entry, answer: { status: "pending" } }
            : entry,
        ),
      };
    case "chat-event":
      return {
        entries: state.entries.map((entry) =>
          entry.id === action.id
            ? { ...entry, answer: reduceAnswer(entry.answer, action.event) }
            : entry,
        ),
      };
    case "reset":
      return initialConversation;
  }
}

const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/** "Hoje, 14:31" for today, "28/10, 14:31" otherwise. */
function formatSentAt(sentAt: Date, now: Date = new Date()): string {
  const time = timeFormat.format(sentAt);
  const sameDay = sentAt.toDateString() === now.toDateString();
  return sameDay ? `Hoje, ${time}` : `${dayFormat.format(sentAt)}, ${time}`;
}

export { conversationReducer, formatSentAt, initialConversation, isInFlight };
export type { AnswerState, ConversationAction, ConversationEntry, ConversationState };
