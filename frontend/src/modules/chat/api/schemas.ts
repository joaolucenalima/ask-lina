import { z } from "zod";

/** Wire format of `POST /api/chat` (snake_case, as the backend sends it). */

const citationSchema = z.object({
  chunk_id: z.string(),
  doc_id: z.string(),
  version: z.string(),
  item: z.string(),
  excerpt: z.string(),
});

const linaAnswerSchema = z.object({
  action: z.enum(["answer", "abstain_and_escalate", "keep_sources"]),
  answer: z.string(),
  citations: z.array(citationSchema),
  limitations: z.string(),
  reference_date: z.iso.date(),
  escalation_reason: z.string().nullable().optional(),
  escalation_category: z.string().nullable().optional(),
  ticket_id: z.string().nullable().optional(),
});

const statusEventSchema = z.object({
  stage: z.string(),
  message: z.string(),
  trace_id: z.string().optional(),
});

const deltaEventSchema = z.object({ text: z.string(), attempt: z.number().int().nonnegative() });

const finalEventSchema = z.object({
  trace_id: z.string(),
  cache_hit: z.boolean(),
  latency_ms: z.number(),
  answer: linaAnswerSchema,
});

const errorEventSchema = z.object({ message: z.string() });

type LinaAnswerDto = z.infer<typeof linaAnswerSchema>;
type FinalEventDto = z.infer<typeof finalEventSchema>;

export {
  citationSchema,
  deltaEventSchema,
  errorEventSchema,
  finalEventSchema,
  linaAnswerSchema,
  statusEventSchema,
};
export type { FinalEventDto, LinaAnswerDto };
