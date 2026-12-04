import * as React from "react";
import { conversationReducer, initialConversation, type ConversationEntry } from "./conversation";

type Conversation = {
  entries: ConversationEntry[];
  /** True while the last question has no final answer: the composer stays disabled. */
  waiting: boolean;
  /** `referenceDate` (ISO) is the date the answer must be valid for; the API call will use it. */
  send: (text: string, referenceDate: string) => void;
  reset: () => void;
};

/**
 * In-memory conversation state for the home route. `send` is called from the submit handler
 * (never from an effect).
 */
function useConversation(): Conversation {
  const [state, dispatch] = React.useReducer(conversationReducer, initialConversation);
  const last = state.entries.at(-1);

  const send = React.useCallback((text: string, referenceDate: string) => {
    dispatch({
      type: "question-sent",
      id: crypto.randomUUID(),
      text,
      sentAt: new Date(),
      referenceDate,
    });
    // Phase 9 seam: start the SSE stream here and dispatch its events to the reducer.
  }, []);
  const reset = React.useCallback(() => dispatch({ type: "reset" }), []);

  return { entries: state.entries, waiting: last?.answer.status === "pending", send, reset };
}

export { useConversation };
export type { Conversation };
