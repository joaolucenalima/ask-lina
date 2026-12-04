/** Test helpers: synthetic SSE responses for a mocked `fetch`. */

const encoder = new TextEncoder();

/** `event: name` + one `data:` line, ended by a blank line. */
function frame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** A 200 `text/event-stream` response that delivers each string as its own chunk. */
function sseResponse(chunks: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
}

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
}

type FinalOptions = {
  action?: "answer" | "abstain_and_escalate" | "keep_sources";
  answer?: string;
  ticketId?: string | null;
  citations?: Array<{
    chunk_id: string;
    doc_id: string;
    version: string;
    item: string;
    excerpt: string;
  }>;
};

/** The payload of a valid `final` event. */
function finalPayload({
  action = "answer",
  answer = "O prazo é de cinco dias úteis.",
  ticketId = null,
  citations = [
    {
      chunk_id: "regulamento@2.0#5.2",
      doc_id: "regulamento",
      version: "2.0",
      item: "5.2",
      excerpt: "cinco dias úteis",
    },
  ],
}: FinalOptions = {}) {
  return {
    trace_id: "trace-1",
    cache_hit: false,
    latency_ms: 1200,
    answer: {
      action,
      answer,
      citations,
      limitations: "A base não diz nada sobre feriados.",
      reference_date: "2026-10-28",
      escalation_reason: null,
      escalation_category: null,
      ticket_id: ticketId,
    },
  };
}

export { finalPayload, frame, jsonResponse, sseResponse };
