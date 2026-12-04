import type { TraceEventDto } from "../api/schemas";

type TraceAction = "answer" | "abstain_and_escalate" | "keep_sources";
type OutcomeTone = "success" | "info" | "warning" | "error";
type Outcome = {
  id: "answered" | "kept" | "escalated" | "error";
  label: string;
  tone: OutcomeTone;
};

type TraceOrigin = "chat" | "api" | "cli" | "eval";

const originLabels: Record<TraceOrigin, string> = {
  chat: "Chat",
  api: "API",
  cli: "CLI",
  eval: "Eval",
};

type TraceRow = {
  traceId: string;
  question: string;
  origin: TraceOrigin;
  /** `null` for traces with no conversation (CLI, evals, API without a session). */
  sessionId: string | null;
  sessionTitle: string;
  action: TraceAction;
  escalationCategory: string | null;
  referenceDate: string;
  createdAt: Date;
  cacheHit: boolean;
  latencyMs: number | null;
  tokensTotal: number | null;
  tokensCached: number | null;
};

type TracePage = {
  total: number;
  localTraces: boolean;
  limit: number;
  offset: number;
  rows: TraceRow[];
};

/** What happened to the question, as the person reads it. A technical error is an escalation too. */
function outcomeOf(action: TraceAction, category: string | null): Outcome {
  if (action === "answer") return { id: "answered", label: "Respondido", tone: "success" };
  if (action === "keep_sources") return { id: "kept", label: "Fontes mantidas", tone: "info" };
  if (category === "technical_error") return { id: "error", label: "Erro técnico", tone: "error" };
  return { id: "escalated", label: "Encaminhado", tone: "warning" };
}

const numberFormat = new Intl.NumberFormat("pt-BR");
const decimalFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** "142 ms" under a second, "6,8 s" from then on. */
function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${decimalFormat.format(ms / 1000)} s`;
}

function formatTokens(tokens: number | null): string {
  return tokens === null ? "—" : numberFormat.format(tokens);
}

function cachePercent(total: number | null, cached: number | null): number | null {
  if (!total || cached === null) return null;
  return Math.round((cached / total) * 100);
}

const pad = (value: number) => String(value).padStart(2, "0");
const clock = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const dayKey = (date: Date) => date.getFullYear() * 10_000 + date.getMonth() * 100 + date.getDate();

/** "hoje, 14:32", "ontem, 18:52" or "02/12, 09:41". */
function formatWhen(date: Date, now: Date = new Date()): string {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return `hoje, ${clock(date)}`;
  if (dayKey(date) === dayKey(yesterday)) return `ontem, ${clock(date)}`;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}, ${clock(date)}`;
}

/** "28/10/2026 às 14:32". */
function formatDateTime(date: Date): string {
  return `${formatIsoDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`)} às ${clock(date)}`;
}

/** "2026-10-28" -> "28/10/2026". */
function formatIsoDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

// --- timeline -----------------------------------------------------------------------------------

type StepKind = "model" | "tool" | "guard" | "error";

type TimelineStep = {
  id: string;
  seq: number;
  kind: StepKind;
  /** Name as written in the trace (`model.call`, `search_passages`…), shown beside the title. */
  technicalName: string;
  title: string;
  subtitle: string;
  startMs: number;
  durationMs: number;
  event: TraceEventDto;
};

type Timeline = { steps: TimelineStep[]; totalMs: number };

const num = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const ordinal = (n: number) => `${n}ª volta`;

const toolTitles: Record<string, string> = {
  search_passages: "Busca de trechos",
  get_item: "Item exato",
  list_effective_documents: "Documentos vigentes",
  calculate: "Cálculo",
};

function toolSubtitle(data: Record<string, unknown>): string {
  if (data.is_error) return "falhou";
  const tool = str(data.tool);
  const input = (data.input ?? {}) as Record<string, unknown>;
  if (tool === "get_item") return `${str(input.doc_id) ?? "?"} ${str(input.item) ?? ""}`.trim();
  if (tool === "calculate") return String(data.result ?? "");
  const count = list(data.passages).length;
  const parts = [plural(count, "trecho", "trechos")];
  if (input.include_history === true) parts.push("com histórico");
  return parts.join(" · ");
}

const guardVerdicts: Record<string, string> = {
  approved: "aprovado",
  converted: "convertido em encaminhamento",
  model_abstained: "o modelo se absteve",
  no_model_answer: "sem resposta do modelo",
};

/**
 * The steps of a trace, in order, as bars on a time axis. Events that carry `latency_ms` end at
 * their `elapsed_ms`; the others (guards, cache) span the time since the previous event.
 */
function buildTimeline(events: TraceEventDto[]): Timeline {
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const steps: TimelineStep[] = [];
  let previousEnd = 0;
  let modelRound = 0;
  let totalMs = 0;

  for (const event of ordered) {
    totalMs = Math.max(totalMs, event.elapsed_ms);
    const { data } = event;
    const latency = num(data.latency_ms);
    const startMs = latency === undefined ? previousEnd : Math.max(0, event.elapsed_ms - latency);
    const durationMs = latency ?? Math.max(0, event.elapsed_ms - previousEnd);
    const base = { id: `${event.seq}`, seq: event.seq, startMs, durationMs, event };
    let step: TimelineStep | undefined;

    switch (event.event) {
      case "input.guard": {
        const flags = list(data.flags).length;
        step = {
          ...base,
          kind: "guard",
          technicalName: "input.guard",
          title: "Entrada verificada",
          subtitle: data.rejected
            ? "pergunta rejeitada"
            : flags
              ? `${plural(flags, "sinal", "sinais")} de injeção`
              : "input.guard",
        };
        break;
      }
      case "cache.lookup": {
        const status = str(data.status);
        step = {
          ...base,
          kind: "guard",
          technicalName: "cache.lookup",
          title: "Cache de respostas",
          subtitle:
            status === "hit"
              ? "resposta encontrada"
              : status === "miss"
                ? "não encontrada"
                : "não consultado",
        };
        break;
      }
      case "model.call": {
        modelRound += 1;
        const stop = str(data.stop_reason);
        step = {
          ...base,
          kind: "model",
          technicalName: "model.call",
          title: `Modelo · ${ordinal(modelRound)}`,
          subtitle:
            stop === "tool_use"
              ? "pediu ferramentas"
              : stop === "end_turn"
                ? "respondeu"
                : (stop ?? ""),
        };
        break;
      }
      case "model.error": {
        const retry = data.retry === true;
        step = {
          ...base,
          kind: "error",
          technicalName: "model.error",
          title: retry ? "Modelo · falha e nova tentativa" : "Modelo · falha",
          subtitle: `falhou: ${str(data.error_type) ?? str(data.kind) ?? "erro"}`,
        };
        break;
      }
      case "tool.call": {
        const tool = str(data.tool) ?? "tool";
        step = {
          ...base,
          kind: data.is_error ? "error" : "tool",
          technicalName: tool,
          title: toolTitles[tool] ?? tool,
          subtitle: toolSubtitle(data),
        };
        break;
      }
      case "tool.failure":
        step = {
          ...base,
          kind: "error",
          technicalName: "tool.failure",
          title: "Falha numa ferramenta",
          subtitle: str(data.tool) ?? "",
        };
        break;
      case "guard.reinforcement":
        step = {
          ...base,
          kind: "guard",
          technicalName: "guard.reinforcement",
          title: "Reforço do operador",
          subtitle:
            str(data.kind) === "documents" ? "trecho com instrução" : "pergunta com instrução",
        };
        break;
      case "loop.retry":
        step = {
          ...base,
          kind: "guard",
          technicalName: "loop.retry",
          title: "Nova tentativa",
          subtitle: str(data.reason) ?? "",
        };
        break;
      case "output.guard":
        step = {
          ...base,
          kind: "guard",
          technicalName: "output.guard",
          title: "Guard de saída",
          subtitle: guardVerdicts[str(data.verdict) ?? ""] ?? str(data.verdict) ?? "",
        };
        break;
    }
    if (step) steps.push(step);
    previousEnd = event.elapsed_ms;
  }
  return { steps, totalMs };
}

/** Axis ticks in whole seconds that fit in `totalMs`; always at least `0 s`. */
function axisTicks(totalMs: number): number[] {
  const seconds = Math.max(1, Math.ceil(totalMs / 1000));
  const step = seconds <= 8 ? 1 : seconds <= 16 ? 2 : seconds <= 40 ? 5 : 10;
  const ticks: number[] = [];
  for (let value = 0; value <= seconds; value += step) ticks.push(value);
  return ticks;
}

// --- summary ------------------------------------------------------------------------------------

type TraceSummary = {
  question: string;
  startedAt: Date | undefined;
  referenceDate: string | undefined;
  action: TraceAction | undefined;
  category: string | null;
  latencyMs: number | undefined;
  tokensTotal: number | undefined;
  tokensCached: number | undefined;
  modelCalls: number;
  ticketId: string | null;
};

const sumUsage = (usage: unknown): number =>
  Object.values((usage ?? {}) as Record<string, unknown>).reduce<number>(
    (sum, value) => sum + (typeof value === "number" ? value : 0),
    0,
  );

function summarize(events: TraceEventDto[]): TraceSummary {
  const start = events.find((event) => event.event === "trace.start");
  const final = events.find((event) => event.event === "answer.final");
  const usage = (final?.data.usage ?? undefined) as Record<string, unknown> | undefined;
  const action = str(final?.data.action) as TraceAction | undefined;
  return {
    question: str(start?.data.question) ?? "",
    startedAt: start ? new Date(start.ts) : undefined,
    referenceDate: str(start?.data.reference_date),
    action,
    category: str(final?.data.escalation_category) ?? null,
    latencyMs: num(final?.data.latency_ms),
    tokensTotal: usage ? sumUsage(usage) : undefined,
    tokensCached: usage ? num(usage.cache_read_input_tokens) : undefined,
    modelCalls: events.filter(
      (event) => event.event === "model.call" || event.event === "model.error",
    ).length,
    ticketId: str(final?.data.ticket_id) ?? null,
  };
}

export {
  originLabels,
  axisTicks,
  buildTimeline,
  cachePercent,
  formatDateTime,
  formatDuration,
  formatIsoDate,
  formatTokens,
  formatWhen,
  outcomeOf,
  summarize,
};
export type {
  TraceOrigin,
  Outcome,
  OutcomeTone,
  StepKind,
  Timeline,
  TimelineStep,
  TraceAction,
  TracePage,
  TraceRow,
  TraceSummary,
};
