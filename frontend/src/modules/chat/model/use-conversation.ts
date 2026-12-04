import * as React from "react";
import { describeChatError, streamChat } from "../api/stream";
import {
  conversationReducer,
  initialConversation,
  isInFlight,
  type ConversationEntry,
} from "./conversation";
import type { ChatEvent } from "./events";

type Conversation = {
  entries: ConversationEntry[];
  /** True while the last question has no final answer: the composer stays disabled. */
  waiting: boolean;
  /** `referenceDate` (ISO) is the date the answer must be valid for. */
  send: (text: string, referenceDate: string) => void;
  /** Sends an `incomplete` question again, with its own reference date, as a new request. */
  retry: (entryId: string) => void;
  reset: () => void;
};

/**
 * Conversation state for the home route, fed by the chat stream. `send` and `retry` are called
 * from event handlers (never from an effect). One session id per conversation lives in memory;
 * "Nova conversa" starts a new one and aborts the stream in flight, as does unmounting.
 */
function useConversation(
  activeSession?: string,
  entries: ConversationEntry[] = initialConversation.entries,
  onFinal?: (session: string) => void,
): Conversation {
  const [state, dispatch] = React.useReducer(conversationReducer, { entries });
  const sessionId = React.useRef(activeSession ?? crypto.randomUUID());
  const controller = React.useRef<AbortController | null>(null);
  const last = state.entries.at(-1);

  React.useEffect(() => () => controller.current?.abort(), []);

  const run = React.useCallback(
    async (id: string, question: string, referenceDate: string) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      const emit = (event: ChatEvent) => {
        if (!current.signal.aborted) dispatch({ type: "chat-event", id, event });
      };
      const session = sessionId.current;
      let ended = false;
      try {
        for await (const event of streamChat(
          { sessionId: session, question, referenceDate },
          current.signal,
        )) {
          const saved = event.type === "final" || event.type === "message-saved";
          ended ||= saved || event.type === "failed";
          emit(event);
          if (saved && !current.signal.aborted) onFinal?.(session);
          if (ended) break;
        }
        if (!ended) emit({ type: "failed", reason: "interrupted" });
      } catch (error) {
        emit({ type: "failed", reason: "network", message: describeChatError(error) });
      }
    },
    [onFinal],
  );

  const send = React.useCallback(
    (text: string, referenceDate: string) => {
      const id = crypto.randomUUID();
      dispatch({ type: "question-sent", id, text, sentAt: new Date(), referenceDate });
      void run(id, text, referenceDate);
    },
    [run],
  );

  const retry = React.useCallback(
    (entryId: string) => {
      const entry = state.entries.find((candidate) => candidate.id === entryId);
      if (!entry || entry.answer.status !== "incomplete") return;
      dispatch({ type: "retry-started", id: entryId });
      void run(entryId, entry.question.text, entry.question.referenceDate);
    },
    [run, state.entries],
  );

  const reset = React.useCallback(() => {
    controller.current?.abort();
    sessionId.current = crypto.randomUUID();
    dispatch({ type: "reset" });
  }, []);

  return {
    entries: state.entries,
    waiting: last ? isInFlight(last.answer) : false,
    send,
    retry,
    reset,
  };
}

export { useConversation };
export type { Conversation };
