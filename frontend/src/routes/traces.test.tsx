import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearTraceCache } from "@/modules/traces/model/trace-detail";
import { jsonResponse } from "@/test/sse";
import { routeTree } from "../routeTree.gen";

afterEach(() => {
  vi.unstubAllGlobals();
  clearTraceCache();
});

type Handler = (url: string) => Response | Promise<Response>;

function stubFetch(handler: Handler) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/sessions") {
      return Promise.resolve(
        jsonResponse({
          sessions: [
            {
              session_id: "conv-1",
              title: "Prazo de reclamações",
              started_at: "2026-10-28T14:32:00",
              updated_at: "2026-10-28T14:35:00",
              turns: 3,
              expires_at: null,
            },
          ],
        }),
      );
    }
    return Promise.resolve(handler(url));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function renderAt(url: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    defaultPendingMs: 10_000,
  });
  render(<RouterProvider router={router} />);
  return router;
}

function row(id: string, overrides: Record<string, unknown> = {}) {
  return {
    trace_id: id,
    question: `Pergunta ${id}`,
    session_id: "conv-1",
    session_title: "Prazo de reclamações",
    origin: "chat",
    action: "answer",
    escalation_category: null,
    reference_date: "2026-10-28",
    created_at: "2026-10-28T14:32:00",
    cache_hit: false,
    latency_ms: 6800,
    tokens_total: 4212,
    tokens_cached: 3000,
    ...overrides,
  };
}

function list(rows: unknown[], overrides: Record<string, unknown> = {}) {
  return { total: rows.length, limit: 20, offset: 0, traces: rows, ...overrides };
}

const TRACE_ID = "7a39c2f4b801";

function detail() {
  let seq = 0;
  const ev = (event: string, elapsed_ms: number, data: Record<string, unknown> = {}) => ({
    trace_id: TRACE_ID,
    seq: ++seq,
    ts: "2026-10-28T17:32:00+00:00",
    elapsed_ms,
    event,
    data,
  });
  return {
    trace_id: TRACE_ID,
    events: [
      ev("trace.start", 0, {
        question: "Qual é o prazo de resposta a reclamações?",
        reference_date: "2026-10-28",
      }),
      ev("input.guard", 4, { flags: [] }),
      ev("model.call", 2100, { latency_ms: 2096, stop_reason: "tool_use", usage: {} }),
      ev("tool.call", 2250, {
        tool: "search_passages",
        latency_ms: 142,
        input: { query: "prazo resposta reclamações", include_history: false },
        passages: [
          { rank: 1, chunk_id: "regulamento@2.0#5.2", status: "effective", score: 0.033 },
          { rank: 2, chunk_id: "regulamento@1.0#5.2", status: "superseded", score: 0.015 },
        ],
      }),
      ev("model.call", 6500, { latency_ms: 4250, stop_reason: "end_turn", usage: {} }),
      ev("output.guard", 6512, { verdict: "approved" }),
      ev("answer.final", 6520, {
        action: "answer",
        citations: ["regulamento@2.0#5.2"],
        latency_ms: 6800,
        usage: {
          input_tokens: 600,
          output_tokens: 400,
          cache_read_input_tokens: 3212,
          cache_creation_input_tokens: 0,
        },
      }),
    ],
  };
}

describe("traces route", () => {
  it("shows skeletons without invented rows while loading", async () => {
    const pending = Promise.withResolvers<Response>();
    stubFetch(() => pending.promise as unknown as Response);
    await renderAt("/traces");

    const loading = await screen.findByRole("status");
    expect(loading).toHaveTextContent("Carregando traces");
    expect(screen.queryByRole("table")).toBeNull();
    expect(loading.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(3);
  });

  it("lists the traces as a table with outcome pills and pagination text", async () => {
    const fetchMock = stubFetch(() =>
      jsonResponse(
        list(
          [
            row("7a39c2f4b801"),
            row("c81e0d93a5f2", {
              action: "abstain_and_escalate",
              escalation_category: "no_evidence",
            }),
            row("31fe8c0a9b57", {
              action: "abstain_and_escalate",
              escalation_category: "technical_error",
              tokens_total: null,
              latency_ms: 1200,
            }),
          ],
          { total: 42 },
        ),
      ),
    );
    await renderAt("/traces");

    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row") as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByRole("link", { name: /7a39c2f4b801/ })).toHaveTextContent(
      "7a39c2f4b801",
    );
    expect(within(rows[1]).getByText("Respondido")).toBeInTheDocument();
    expect(within(rows[1]).getByText("6,8 s")).toBeInTheDocument();
    expect(within(rows[1]).getByText("4.212")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Encaminhado")).toBeInTheDocument();
    expect(within(rows[3]).getByText("Erro técnico")).toBeInTheDocument();
    expect(within(rows[3]).getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Mostrando 1–3 de 42 traces")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
    const url = String(
      fetchMock.mock.calls.find(([input]) => String(input).startsWith("/api/traces"))?.[0],
    );
    expect(url).toContain("limit=20");
    expect(url).toContain("offset=0");
    expect(url).toContain("since=");
  });

  it("pages forward with the offset and filters through the API", async () => {
    const fetchMock = stubFetch((url) =>
      jsonResponse(
        list([row("aaaaaaaaaaaa")], { total: 42, offset: url.includes("offset=20") ? 20 : 0 }),
      ),
    );
    await renderAt("/traces");
    await screen.findByRole("table");

    await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes("offset=20"))).toBe(
        true,
      ),
    );
    expect(await screen.findByText("Mostrando 21–21 de 42 traces")).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Desfecho"), "abstain_and_escalate");
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([input]) =>
            String(input).includes("action=abstain_and_escalate") &&
            String(input).includes("offset=0"),
        ),
      ).toBe(true),
    );
    await userEvent.selectOptions(await screen.findByLabelText("Conversa"), "conv-1");
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([input]) => String(input).includes("session_id=conv-1")),
      ).toBe(true),
    );
    await userEvent.selectOptions(screen.getByLabelText("Período"), "all");
    await waitFor(() => {
      const last = String(
        fetchMock.mock.calls.filter(([i]) => String(i).startsWith("/api/traces")).at(-1)?.[0],
      );
      expect(last).not.toContain("since=");
    });
  });

  it("shows the empty state, with a way out when filters caused it", async () => {
    stubFetch(() => jsonResponse(list([], { total: 0 })));
    await renderAt("/traces?action=keep_sources");

    expect(await screen.findByText("Nenhum trace com esses filtros")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(await screen.findByText("Ainda não há traces")).toBeInTheDocument();
  });

  it("shows the connection error and retries", async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return calls === 1
        ? jsonResponse({ detail: "x" }, { status: 503 })
        : jsonResponse(list([row("aaaaaaaaaaaa")]));
    });
    await renderAt("/traces");

    const alert = await screen.findByRole("alert");
    expect(alert.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("lina-alerta.png"),
    );
    expect(alert).toHaveTextContent("Não foi possível carregar os traces.");
    expect(alert).toHaveTextContent("Confira a conexão e tente de novo.");
    await userEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });
});

describe("traces without an owner (dev flag)", () => {
  it("hides the origin filter when the server does not list them", async () => {
    stubFetch(() => jsonResponse(list([row("aaaaaaaaaaaa")])));
    await renderAt("/traces");

    await screen.findByRole("table");
    expect(screen.queryByLabelText("Origem")).toBeNull();
  });

  it("shows the origin filter and a discreet origin label with an empty conversation", async () => {
    const fetchMock = stubFetch(() =>
      jsonResponse(
        list(
          [
            row("aaaaaaaaaaaa"),
            row("bbbbbbbbbbbb", { origin: "cli", session_id: null, session_title: "" }),
          ],
          { local_traces: true },
        ),
      ),
    );
    await renderAt("/traces");

    const table = await screen.findByRole("table");
    expect(within(table).getByText("CLI · —")).toBeInTheDocument();
    expect(within(table).queryByText(/^Chat ·/)).toBeNull();

    await userEvent.selectOptions(screen.getByLabelText("Origem"), "eval");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes("origin=eval"))).toBe(
        true,
      ),
    );
  });
});

describe("trace detail modal", () => {
  it("opens from the ID link with the summary, timeline and step panel, and closes on Esc", async () => {
    stubFetch((url) =>
      url.startsWith(`/api/traces/${TRACE_ID}`)
        ? jsonResponse(detail())
        : jsonResponse(list([row(TRACE_ID)])),
    );
    const router = await renderAt("/traces");

    const link = await screen.findByRole("link", { name: /7a39c2f4b801/ });
    await userEvent.click(link);

    const dialog = await screen.findByRole("dialog", {
      name: "Qual é o prazo de resposta a reclamações?",
    });
    expect(router.state.location.search).toMatchObject({ trace: TRACE_ID });
    expect(within(dialog).getByText("Respondido")).toBeInTheDocument();
    expect(within(dialog).getByText(/4\.212 · 76% cache/)).toBeInTheDocument();
    expect(within(dialog).getByText("2 chamadas")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Copiar trace ID" })).toBeInTheDocument();
    // The first tool step is selected: passages with status and the cited mark.
    const search = within(dialog).getByRole("button", { name: /Busca de trechos/ });
    expect(search).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByText("regulamento 2.0 · item 5.2")).toBeInTheDocument();
    expect(within(dialog).getByText("Citado")).toBeInTheDocument();
    expect(within(dialog).getByText("Substituído")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: /Guard de saída/ }));
    expect(within(dialog).getByText("Nenhum problema apontado.")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.search).not.toHaveProperty("trace");
    await waitFor(() => expect(screen.getByRole("link", { name: /7a39c2f4b801/ })).toHaveFocus());
  });

  it("shows the not-found state for a missing trace", async () => {
    stubFetch((url) =>
      url.startsWith("/api/traces/")
        ? jsonResponse({ detail: "x" }, { status: 404 })
        : jsonResponse(list([row("aaaaaaaaaaaa")])),
    );
    await renderAt(`/traces?trace=${TRACE_ID}`);

    expect(await screen.findByText("Trace não encontrado")).toBeInTheDocument();
  });

  it("shows the connection error and retries", async () => {
    let calls = 0;
    stubFetch((url) => {
      if (!url.startsWith(`/api/traces/${TRACE_ID}`)) return jsonResponse(list([row(TRACE_ID)]));
      calls += 1;
      return calls === 1
        ? jsonResponse({ detail: "histórico indisponível" }, { status: 503 })
        : jsonResponse(detail());
    });
    await renderAt(`/traces?trace=${TRACE_ID}`);

    const dialog = await screen.findByRole("dialog");
    const retry = await within(dialog).findByRole("button", { name: "Tentar de novo" });
    await act(async () => {
      await userEvent.click(retry);
    });
    expect(await screen.findByText("Linha do tempo · 6,5 s")).toBeInTheDocument();
  });

  it("shows the loading skeleton while the trace is fetched", async () => {
    const pending = Promise.withResolvers<Response>();
    stubFetch((url) =>
      url.startsWith(`/api/traces/${TRACE_ID}`)
        ? (pending.promise as unknown as Response)
        : jsonResponse(list([row(TRACE_ID)])),
    );
    await renderAt(`/traces?trace=${TRACE_ID}`);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Carregando trace")).toBeInTheDocument();
  });
});
