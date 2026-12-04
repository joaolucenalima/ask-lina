import { z } from "zod";
import { request } from "@/shared/api/api";
import type { ConversationEntry } from "../model/conversation";
import { linaAnswerSchema } from "./schemas";
import { toAnswerResult } from "./stream";

const sessionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const sessionsSchema = z.object({
  sessions: z.array(z.object({ session_id: sessionIdSchema, title: z.string() })),
});
const messagesSchema = z.object({
  session_id: sessionIdSchema,
  handoff_ticket_id: z.string().nullable().optional(),
  messages: z.array(
    z.object({
      created_at: z.string().refine((date) => Number.isFinite(Date.parse(date))),
      reference_date: z.iso.date(),
      question: z.string(),
      action: linaAnswerSchema.shape.action.nullable(),
      answer_text: z.string(),
      answer: linaAnswerSchema.nullable(),
      trace_id: z.string().nullable(),
      cache_hit: z.boolean(),
    }),
  ),
});

function listSessions(signal: AbortSignal) {
  return request("/api/sessions", { schema: sessionsSchema, signal });
}

async function loadEntries(sessionId: string, signal: AbortSignal): Promise<ConversationEntry[]> {
  const result = await request(`/api/sessions/${sessionId}/messages`, {
    schema: messagesSchema,
    signal,
  });

  return result.messages.map((message, index) => ({
    id: `${result.session_id}-${index}`,
    question: {
      text: message.question,
      sentAt: new Date(message.created_at),
      referenceDate: message.reference_date,
    },
    answer:
      message.action === null
        ? { status: "saved", ticketId: result.handoff_ticket_id ?? undefined }
        : toAnswerResult({
            ...message,
            answer: message.answer ?? {
              action: message.action,
              answer: message.answer_text,
              citations: [],
              limitations: "",
              reference_date: message.reference_date,
            },
          }),
  }));
}

export { listSessions, loadEntries, sessionIdSchema };
