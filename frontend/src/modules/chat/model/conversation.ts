/** State of Lina's answer to one question. Later statuses (draft, answered, ...) join this union. */
type AnswerState = { status: "pending" };

type ConversationEntry = {
  id: string;
  /** `referenceDate` is the ISO date (`yyyy-mm-dd`) the question was sent with. */
  question: { text: string; sentAt: Date; referenceDate: string };
  answer: AnswerState;
};

type ConversationState = { entries: ConversationEntry[] };

type ConversationAction =
  | { type: "question-sent"; id: string; text: string; sentAt: Date; referenceDate: string }
  | { type: "reset" };

const initialConversation: ConversationState = { entries: [] };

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

export { conversationReducer, formatSentAt, initialConversation };
export type { AnswerState, ConversationAction, ConversationEntry, ConversationState };
