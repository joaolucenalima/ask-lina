import { z } from "zod";

const traceRowSchema = z.object({
  trace_id: z.string(),
  question: z.string(),
  session_id: z.string().nullable(),
  session_title: z.string(),
  origin: z.enum(["chat", "api", "cli", "eval"]),
  action: z.enum(["answer", "abstain_and_escalate", "keep_sources"]),
  escalation_category: z.string().nullable(),
  reference_date: z.string(),
  created_at: z.string(),
  cache_hit: z.boolean(),
  latency_ms: z.number().nullable(),
  tokens_total: z.number().nullable(),
  tokens_cached: z.number().nullable(),
});

const traceListSchema = z.object({
  total: z.number(),
  local_traces: z.boolean().default(false),
  limit: z.number(),
  offset: z.number(),
  traces: z.array(traceRowSchema),
});

const traceEventSchema = z.object({
  trace_id: z.string(),
  seq: z.number(),
  ts: z.string(),
  elapsed_ms: z.number(),
  event: z.string(),
  data: z.record(z.string(), z.unknown()),
});

const traceDetailSchema = z.object({
  trace_id: z.string(),
  events: z.array(traceEventSchema),
});

type TraceListDto = z.infer<typeof traceListSchema>;
type TraceEventDto = z.infer<typeof traceEventSchema>;
type TraceDetailDto = z.infer<typeof traceDetailSchema>;

export { traceDetailSchema, traceListSchema };
export type { TraceDetailDto, TraceEventDto, TraceListDto };
