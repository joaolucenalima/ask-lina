import { describe, expect, it } from "vitest";
import type { TraceEventDto } from "../api/schemas";
import {
  axisTicks,
  buildTimeline,
  cachePercent,
  formatDuration,
  formatWhen,
  outcomeOf,
  summarize,
} from "./traces";

let seq = 0;
function event(name: string, elapsed: number, data: Record<string, unknown> = {}): TraceEventDto {
  seq += 1;
  return {
    trace_id: "7a39c2f4b801",
    seq,
    ts: "2026-10-28T17:32:00+00:00",
    elapsed_ms: elapsed,
    event: name,
    data,
  };
}

function guardedTrace(): TraceEventDto[] {
  seq = 0;
  return [
    event("trace.start", 0, { question: "Qual o prazo?", reference_date: "2026-10-28" }),
    event("input.guard", 4, { flags: [] }),
    event("cache.lookup", 7, { status: "miss" }),
    event("model.call", 2107, { latency_ms: 2100, stop_reason: "tool_use" }),
    event("tool.call", 2250, {
      tool: "search_passages",
      latency_ms: 142,
      input: { query: "prazo", include_history: false },
      passages: [{ rank: 1, chunk_id: "regulamento@2.0#5.2", status: "effective", score: 0.03 }],
    }),
    event("model.error", 3150, { latency_ms: 900, retry: true, error_type: "overloaded_error" }),
    event("model.call", 6550, { latency_ms: 3400, stop_reason: "end_turn" }),
    event("output.guard", 6562, { verdict: "converted", promise_problems: ["24 horas"] }),
    event("answer.final", 6570, {
      action: "abstain_and_escalate",
      escalation_category: "no_evidence",
      latency_ms: 6570,
      usage: {
        input_tokens: 200,
        output_tokens: 100,
        cache_read_input_tokens: 700,
        cache_creation_input_tokens: 0,
      },
      ticket_id: "T-0042",
    }),
  ];
}

describe("outcomeOf", () => {
  it.each([
    ["answer", null, "Respondido", "success"],
    ["keep_sources", null, "Fontes mantidas", "info"],
    ["abstain_and_escalate", "no_evidence", "Encaminhado", "warning"],
    ["abstain_and_escalate", "technical_error", "Erro técnico", "error"],
  ] as const)("%s/%s", (action, category, label, tone) => {
    expect(outcomeOf(action, category)).toMatchObject({ label, tone });
  });
});

describe("formatting", () => {
  it("formats durations in ms and seconds with a decimal comma", () => {
    expect(formatDuration(142)).toBe("142 ms");
    expect(formatDuration(6800)).toBe("6,8 s");
    expect(formatDuration(null)).toBe("—");
  });

  it("computes the cache share and tolerates missing numbers", () => {
    expect(cachePercent(1000, 710)).toBe(71);
    expect(cachePercent(null, 3)).toBeNull();
    expect(cachePercent(0, 0)).toBeNull();
  });

  it("writes today, yesterday and older dates", () => {
    const now = new Date(2026, 11, 4, 15, 0);
    expect(formatWhen(new Date(2026, 11, 4, 14, 32), now)).toBe("hoje, 14:32");
    expect(formatWhen(new Date(2026, 11, 3, 18, 52), now)).toBe("ontem, 18:52");
    expect(formatWhen(new Date(2026, 11, 2, 9, 41), now)).toBe("02/12, 09:41");
  });

  it("keeps axis ticks to whole seconds within the span", () => {
    expect(axisTicks(6570)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(axisTicks(30_000)).toEqual([0, 5, 10, 15, 20, 25, 30]);
  });
});

describe("buildTimeline", () => {
  it("derives labelled steps, kinds and spans from the events", () => {
    const { steps, totalMs } = buildTimeline(guardedTrace());

    expect(totalMs).toBe(6570);
    expect(steps.map((step) => step.title)).toEqual([
      "Entrada verificada",
      "Cache de respostas",
      "Modelo · 1ª volta",
      "Busca de trechos",
      "Modelo · falha e nova tentativa",
      "Modelo · 2ª volta",
      "Guard de saída",
    ]);
    expect(steps.map((step) => step.kind)).toEqual([
      "guard",
      "guard",
      "model",
      "tool",
      "error",
      "model",
      "guard",
    ]);
    const search = steps[3];
    expect(search).toMatchObject({ startMs: 2108, durationMs: 142, subtitle: "1 trecho" });
    expect(steps[1]).toMatchObject({ subtitle: "não encontrada", durationMs: 3 });
    expect(steps[6]?.subtitle).toBe("convertido em encaminhamento");
  });
});

describe("summarize", () => {
  it("reads the question, outcome, tokens and model calls", () => {
    const summary = summarize(guardedTrace());

    expect(summary).toMatchObject({
      question: "Qual o prazo?",
      action: "abstain_and_escalate",
      category: "no_evidence",
      latencyMs: 6570,
      tokensTotal: 1000,
      tokensCached: 700,
      modelCalls: 3,
      ticketId: "T-0042",
    });
  });
});
