import { ApiError, streamSse } from "@/shared/api/api";
import { z } from "zod";
import type { SseMessage } from "@/shared/api/sse";
import type { Source } from "@/shared/ui/lina/source-types";
import type { AnswerAction, AnswerResult, ChatEvent } from "../model/events";
import {
  deltaEventSchema,
  errorEventSchema,
  finalEventSchema,
  statusEventSchema,
  type LinaAnswerDto,
} from "./schemas";

type ChatRequest = { sessionId: string; question: string; referenceDate: string };

/** `regulamento` + `2.0` -> `regulamento-v2.md`, the file name of the corpus document. */
function sourceFileName(docId: string, version: string): string {
  return `${docId}-v${version.split(".")[0]}.md`;
}

const messageSavedSchema = z.object({ ticket_id: z.string().min(1) });

const actions = {
  answer: "answered",
  keep_sources: "sources-kept",
  abstain_and_escalate: "escalated",
} as const satisfies Record<string, AnswerAction>;

/** DTO -> model: camelCase, `Citation` -> `Source`. */
function toAnswerResult(dto: {
  answer: LinaAnswerDto;
  trace_id?: string | null;
  latency_ms?: number;
  cache_hit: boolean;
}): AnswerResult {
  const { answer } = dto;
  const sources: Source[] = answer.citations.map((citation) => ({
    id: citation.chunk_id,
    fileName: sourceFileName(citation.doc_id, citation.version),
    docId: citation.doc_id,
    version: citation.version,
    item: citation.item,
    excerpt: citation.excerpt,
  }));
  return {
    status: actions[answer.action],
    text: answer.answer,
    sources,
    limitations: answer.limitations,
    referenceDate: answer.reference_date,
    ticketId: answer.ticket_id ?? undefined,
    traceId: dto.trace_id ?? undefined,
    latencyMs: dto.latency_ms,
    cacheHit: dto.cache_hit,
  };
}

function parseJson(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/**
 * Turns one SSE message into a model event. Progress events (`status`, `delta`) that do not
 * validate are dropped; they are only a draft. A `final` that does not validate becomes a failure
 * (fail-closed: an unvalidated answer is never shown).
 */
function toChatEvent({ event, data }: SseMessage): ChatEvent | null {
  const json = parseJson(data);
  switch (event) {
    case "status": {
      const parsed = statusEventSchema.safeParse(json);
      return parsed.success
        ? { type: "status", message: parsed.data.message, traceId: parsed.data.trace_id }
        : null;
    }
    case "delta": {
      const parsed = deltaEventSchema.safeParse(json);
      return parsed.success
        ? { type: "delta", text: parsed.data.text, attempt: parsed.data.attempt }
        : null;
    }
    case "message_saved": {
      const parsed = messageSavedSchema.safeParse(json);
      return parsed.success
        ? { type: "message-saved", ticketId: parsed.data.ticket_id }
        : { type: "failed", reason: "invalid" };
    }
    case "final": {
      const parsed = finalEventSchema.safeParse(json);
      return parsed.success
        ? { type: "final", result: toAnswerResult(parsed.data) }
        : { type: "failed", reason: "invalid" };
    }
    case "error": {
      const parsed = errorEventSchema.safeParse(json);
      return {
        type: "failed",
        reason: "error",
        message: parsed.success ? parsed.data.message : undefined,
      };
    }
    default:
      return null;
  }
}

/**
 * Sends the question and yields model events until the stream ends. HTTP errors before the stream
 * and network failures are thrown (see `describeChatError`); the caller decides what an ending
 * without `final` or `failed` means.
 */
async function* streamChat(
  { sessionId, question, referenceDate }: ChatRequest,
  signal?: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const body = { session_id: sessionId, question, reference_date: referenceDate };
  for await (const message of streamSse("/api/chat", body, { signal })) {
    const event = toChatEvent(message);
    if (event) yield event;
  }
}

/** PT-BR message for an HTTP error before the stream; `undefined` means "use the generic one". */
function describeChatError(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.status === 429) {
    const wait = error.retryAfter;
    return wait
      ? `Muitas perguntas em pouco tempo. Aguarde ${wait} ${wait === 1 ? "segundo" : "segundos"} e tente de novo.`
      : (error.detail ?? "Muitas perguntas em pouco tempo. Aguarde um instante e tente de novo.");
  }
  return error.detail;
}

export { describeChatError, sourceFileName, streamChat, toAnswerResult, toChatEvent };
export type { ChatRequest };
