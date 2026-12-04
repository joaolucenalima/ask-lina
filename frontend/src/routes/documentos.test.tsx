import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test/sse";
import { routeTree } from "../routeTree.gen";

afterEach(() => vi.unstubAllGlobals());

async function renderAt(url: string) {
  const documentFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    input === "/api/sessions"
      ? Promise.resolve(jsonResponse({ sessions: [] }))
      : documentFetch(input, init),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    defaultPendingMs: 10_000,
  });
  render(<RouterProvider router={router} />);
  return router;
}

function summary(docId: string, version: string, overrides: Record<string, unknown> = {}) {
  return {
    doc_id: docId,
    title: `Documento ${docId}`,
    version,
    effective_from: "2026-01-01",
    effective_until: null,
    status: "effective",
    is_effective: true,
    supersedes: null,
    superseded_by: null,
    item_titles: [{ item: "1.1", title: "Primeiro" }],
    ...overrides,
  };
}

const listBody = {
  reference_date: "2026-10-28",
  corpus_version: "abc",
  documents: [
    summary("regulamento", "1.0", {
      effective_until: "2026-09-30",
      status: "superseded",
      is_effective: false,
      superseded_by: "2.0",
    }),
    summary("regulamento", "2.0", { effective_from: "2026-10-01", supersedes: "1.0" }),
    summary("taxas", "2.0", {
      effective_from: "2027-01-01",
      status: "future",
      is_effective: false,
    }),
  ],
};

function versionBody(overrides: Record<string, unknown> = {}) {
  return {
    ...summary("regulamento", "1.0", {
      effective_until: "2026-09-30",
      status: "superseded",
      is_effective: false,
      superseded_by: "2.0",
    }),
    reference_date: "2026-10-28",
    corpus_version: "abc",
    effective_version: "2.0",
    items: [{ item: "5.2", title: "Prazo", text: "Dez dias úteis." }],
    ...overrides,
  };
}

describe("documents list route", () => {
  it("shows subtitle skeletons while the document list is loading", async () => {
    const response = Promise.withResolvers<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => response.promise),
    );
    await renderAt("/documentos?date=2026-10-28");

    const loading = await screen.findByRole("status");
    expect(loading).toHaveTextContent("Carregando documentos");
    expect(loading.querySelector('header [data-slot="skeleton"]')).toBeInTheDocument();
    expect(
      loading.querySelector('[data-slot="card"]')?.querySelectorAll('[data-slot="skeleton"]'),
    ).toHaveLength(2);

    response.resolve(jsonResponse(listBody));

    expect(await screen.findByText(/Status em 28\/10\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/substituída pela 2\.0 em 01\/10\/2026/)).toBeInTheDocument();
    expect(loading).not.toBeInTheDocument();
  });

  it("groups the versions by the status from the API and shows the pills", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(listBody)));
    vi.stubGlobal("fetch", fetchMock);
    await renderAt("/documentos?date=2026-10-28");

    const effective = await screen.findByRole("region", { name: /Em vigor/ });
    expect(within(effective).getAllByRole("listitem")).toHaveLength(1);
    const other = screen.getByRole("region", { name: /Outras versões/ });
    expect(within(other).getAllByRole("listitem")).toHaveLength(2);
    expect(within(other).getByText("Futura")).toBeInTheDocument();
    expect(within(other).getByText("Substituída")).toBeInTheDocument();
    expect(screen.getByText(/substituída pela 2\.0 em 01\/10\/2026/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/documents?reference_date=2026-10-28&include_history=true",
      expect.anything(),
    );
  });

  it("shows the error state and retries", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        calls += 1;
        return Promise.resolve(
          calls === 1 ? jsonResponse({ detail: "x" }, { status: 503 }) : jsonResponse(listBody),
        );
      }),
    );
    await renderAt("/documentos?date=2026-10-28");

    const alert = await screen.findByRole("alert");
    expect(alert.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("lina-alerta.png"),
    );
    expect(alert).toHaveTextContent("Não foi possível carregar os documentos.");
    expect(alert).toHaveTextContent("Confira a conexão e tente de novo.");
    await userEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("region", { name: /Em vigor/ })).toBeInTheDocument();
  });
});

describe("document reading route", () => {
  it("superseded version: notice with the successor and a link to the one in force", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(versionBody())));
    vi.stubGlobal("fetch", fetchMock);
    await renderAt("/documentos/regulamento@1.0?date=2026-10-28");

    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("Esta versão foi substituída pela 2.0 em 01/10/2026.");
    expect(screen.getByRole("link", { name: "Ver versão em vigor" })).toHaveAttribute(
      "href",
      expect.stringContaining("/documentos/regulamento%402.0"),
    );
    expect(screen.getByText("Dez dias úteis.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/documents/regulamento/versions/1.0?reference_date=2026-10-28",
      expect.anything(),
    );
  });

  it("future version without one in force: says so and offers no link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            versionBody({
              doc_id: "faq",
              version: "1.0",
              status: "future",
              is_effective: false,
              effective_from: "2026-10-01",
              effective_until: null,
              superseded_by: null,
              effective_version: null,
            }),
          ),
        ),
      ),
    );
    await renderAt("/documentos/faq@1.0?date=2026-09-15");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Ainda não há versão em vigor deste documento.",
    );
    expect(screen.queryByRole("link", { name: "Ver versão em vigor" })).toBeNull();
  });

  it("shows the not-found state on 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ detail: "não encontrado" }, { status: 404 }))),
    );
    await renderAt("/documentos/regulamento@9.0?date=2026-10-28");

    expect(await screen.findByText("Documento não encontrado")).toBeInTheDocument();
  });

  it("shows the error state and retries", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        calls += 1;
        return Promise.resolve(
          calls === 1
            ? jsonResponse({ detail: "x" }, { status: 503 })
            : jsonResponse(versionBody({ status: "effective", is_effective: true })),
        );
      }),
    );
    await renderAt("/documentos/regulamento@1.0?date=2026-10-28");

    const alert = await screen.findByRole("alert");
    expect(alert.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("lina-alerta.png"),
    );
    expect(alert).toHaveTextContent("Não foi possível abrir o documento.");
    expect(alert).toHaveTextContent("Confira a conexão e tente de novo.");
    await userEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("Dez dias úteis.")).toBeInTheDocument();
  });
});
