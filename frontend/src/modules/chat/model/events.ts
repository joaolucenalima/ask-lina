import type { Source } from "@/shared/ui/lina/source-types";

type AnswerAction = "answered" | "sources-kept" | "escalated";

/** A final answer, already validated and mapped from the backend `LinaAnswer`. */
type AnswerResult = {
  /** `answer` -> answered, `keep_sources` -> sources-kept, `abstain_and_escalate` -> escalated. */
  status: AnswerAction;
  text: string;
  sources: Source[];
  /** What the base does not say. Kept in the model only: the design shows no such block. */
  limitations: string;
  /** ISO date the answer was computed for (from the request, never from the model). */
  referenceDate: string;
  /** Set on every escalation. */
  ticketId?: string;
  traceId?: string;
  latencyMs?: number;
  cacheHit: boolean;
};

type FailureReason = "error" | "interrupted" | "invalid" | "network" | "http";

/** What the stream reports to the reducer. */
type ChatEvent =
  | { type: "status"; message?: string; traceId?: string }
  | { type: "delta"; text: string; attempt: number }
  | { type: "message-saved"; ticketId: string }
  | { type: "final"; result: AnswerResult }
  | { type: "failed"; reason: FailureReason; message?: string };

export type { AnswerAction, AnswerResult, ChatEvent, FailureReason };
