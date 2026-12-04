import { ApiError, request } from "@/shared/api/api";
import { type TraceAction, type TraceOrigin, type TracePage, type TraceRow } from "../model/traces";
import {
  traceDetailSchema,
  traceListSchema,
  type TraceDetailDto,
  type TraceListDto,
} from "./schemas";

const PAGE_SIZE = 20;

type TraceQuery = {
  offset?: number;
  action?: TraceAction;
  origin?: TraceOrigin;
  sessionId?: string;
  q?: string;
  /** Inclusive ISO dates (`yyyy-mm-dd`). */
  since?: string;
};

function toRow(dto: TraceListDto["traces"][number]): TraceRow {
  return {
    traceId: dto.trace_id,
    question: dto.question,
    origin: dto.origin,
    sessionId: dto.session_id,
    sessionTitle: dto.session_title,
    action: dto.action,
    escalationCategory: dto.escalation_category,
    referenceDate: dto.reference_date,
    createdAt: new Date(dto.created_at),
    cacheHit: dto.cache_hit,
    latencyMs: dto.latency_ms,
    tokensTotal: dto.tokens_total,
    tokensCached: dto.tokens_cached,
  };
}

/** One page of the caller's own traces, newest first. */
async function getTraces(query: TraceQuery, signal?: AbortSignal): Promise<TracePage> {
  const params = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(query.offset ?? 0),
  });
  if (query.action) params.set("action", query.action);
  if (query.origin) params.set("origin", query.origin);
  if (query.sessionId) params.set("session_id", query.sessionId);
  if (query.q) params.set("q", query.q);
  if (query.since) params.set("since", query.since);
  const dto = await request(`/api/traces?${params}`, { schema: traceListSchema, signal });
  return {
    total: dto.total,
    localTraces: dto.local_traces,
    limit: dto.limit,
    offset: dto.offset,
    rows: dto.traces.map(toRow),
  };
}

type TraceDetailResult =
  | { status: "ok"; trace: TraceDetailDto }
  | { status: "not_found" }
  | { status: "error" };

/** Never rejects: the modal renders each outcome itself (404 is "not found", the rest "error"). */
async function getTrace(traceId: string, signal?: AbortSignal): Promise<TraceDetailResult> {
  try {
    const trace = await request(`/api/traces/${encodeURIComponent(traceId)}`, {
      schema: traceDetailSchema,
      signal,
    });
    return { status: "ok", trace };
  } catch (error) {
    // 404 and 422 (malformed id) both mean there is no such trace to show.
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
      return { status: "not_found" };
    }
    return { status: "error" };
  }
}

export { PAGE_SIZE, getTrace, getTraces };
export type { TraceDetailResult, TraceQuery };
