import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTodayIsoDate } from "@/shared/lib/date";
import { formatIsoDate } from "@/shared/ui/date-field";
import { finalPayload, frame, jsonResponse, sseResponse } from "@/test/sse";
import { routeTree } from "../routeTree.gen";

async function renderAt(url: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  // The conversation talks to the API: keep every request pending.
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url === "/api/sessions"
        ? Promise.resolve(jsonResponse({ sessions: [] }))
        : Promise.resolve(
            new Response(new ReadableStream<Uint8Array>(), {
              headers: { "Content-Type": "text/event-stream" },
            }),
          ),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

const pillName = /^Alterar a data de referência\. Respostas válidas em (.+)$/;

describe("home route reference date", () => {
  it("reads a valid ?date= into the header pill", async () => {
    await renderAt("/?date=2026-09-15");
    expect(await screen.findByRole("button", { name: pillName })).toHaveAccessibleName(
      /15\/09\/2026/,
    );
  });

  it.each(["/", "/?date=2026-02-31", "/?date=abc"])("falls back to today for %s", async (url) => {
    await renderAt(url);
    const pill = await screen.findByRole("button", { name: pillName });
    expect(pill).toHaveAccessibleName(new RegExp(formatIsoDate(getTodayIsoDate())));
  });

  it("changing the date updates the pill, the URL and the Documentos link", async () => {
    const router = await renderAt("/?date=2026-10-28");
    await userEvent.click(await screen.findByRole("button", { name: pillName }));
    await userEvent.selectOptions(
      await screen.findByRole("combobox", { name: "Escolha o ano" }),
      "2027",
    );
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Escolha o mês" }), "0");
    await userEvent.click(await screen.findByRole("button", { name: /15 de janeiro/ }));

    expect(await screen.findByRole("button", { name: /15\/01\/2027/ })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ date: "2027-01-15" });
    const links = screen.getAllByRole("link", { name: /Documentos/ });
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("date=2027-01-15"));
  });

  it("keeps the conversation when the date changes", async () => {
    await renderAt("/?date=2026-10-28");
    await userEvent.type(await screen.findByRole("textbox", { name: "Pergunta" }), "oi{Enter}");
    await userEvent.click(screen.getByRole("button", { name: pillName }));
    await userEvent.click(await screen.findByRole("button", { name: "Ir para o mês anterior" }));
    await userEvent.click(await screen.findByRole("button", { name: /15 de setembro/ }));
    expect(await screen.findByRole("button", { name: /15\/09\/2026/ })).toBeInTheDocument();
    expect(screen.getByRole("log")).toHaveTextContent("oi");
  });

  describe("source panel", () => {
    // Desktop viewport: the panel docks beside the conversation instead of opening as a sheet.
    const originalMatchMedia = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = (query: string) => ({ ...originalMatchMedia(query), matches: true });
    });
    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    const version = () =>
      jsonResponse({
        reference_date: "2026-10-28",
        corpus_version: "abc",
        doc_id: "regulamento",
        title: "Regulamento",
        version: "2.0",
        status: "effective",
        is_effective: true,
        effective_from: "2026-10-01",
        effective_until: null,
        supersedes: "1.0",
        superseded_by: null,
        effective_version: "2.0",
        items: [
          { item: "5.1", title: "Outro item", text: "Texto do outro item." },
          { item: "5.2", title: "Prazo de resposta", text: "Cinco dias úteis." },
        ],
      });

    it("opens from a citation with the cited version and date, highlights the item, and closes", async () => {
      const fetchMock = vi.fn((url: string) => {
        if (url === "/api/sessions") return Promise.resolve(jsonResponse({ sessions: [] }));
        if (url === "/api/chat") {
          return Promise.resolve(sseResponse([frame("final", finalPayload())]));
        }
        return Promise.resolve(version());
      });
      vi.stubGlobal("fetch", fetchMock);
      const router = await renderAt("/?date=2026-10-28");
      await userEvent.type(
        await screen.findByRole("textbox", { name: "Pergunta" }),
        "prazo{Enter}",
      );
      await userEvent.click(await screen.findByRole("button", { name: /regulamento-v2\.md/ }));

      const panel = await screen.findByRole("complementary", { name: "Fonte: regulamento-v2.md" });
      expect(await within(panel).findByText("Cinco dias úteis")).toHaveTextContent(
        "Cinco dias úteis",
      );
      expect(
        within(panel).getByText(/Versão 2\.0 · vigente desde 01\/10\/2026/),
      ).toBeInTheDocument();
      expect(await within(panel).findByText("Texto do outro item.")).toBeInTheDocument();
      expect(panel.querySelector("[data-highlighted]")).toHaveTextContent("5.2 Prazo de resposta");
      expect(router.state.location.search.source).toMatch(/:regulamento$/);
      const documentUrls = fetchMock.mock.calls
        .map(([url]) => url)
        .filter((url) => url.startsWith("/api/documents"));
      expect(documentUrls).toEqual([
        "/api/documents/regulamento/versions/2.0?reference_date=2026-10-28",
      ]);

      await userEvent.click(within(panel).getByRole("button", { name: "Fechar" }));
      expect(screen.queryByRole("complementary", { name: /Fonte/ })).toBeNull();
      expect(router.state.location.search).not.toHaveProperty("source");
    });

    it("shows the error state and retries", async () => {
      let itemCalls = 0;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url === "/api/sessions") return Promise.resolve(jsonResponse({ sessions: [] }));
          if (url === "/api/chat") {
            return Promise.resolve(sseResponse([frame("final", finalPayload())]));
          }
          itemCalls += 1;
          return Promise.resolve(
            itemCalls === 1 ? jsonResponse({ detail: "x" }, { status: 503 }) : version(),
          );
        }),
      );
      await renderAt("/?date=2026-10-28");
      await userEvent.type(
        await screen.findByRole("textbox", { name: "Pergunta" }),
        "prazo{Enter}",
      );
      await userEvent.click(await screen.findByRole("button", { name: /regulamento-v2\.md/ }));
      const panel = await screen.findByRole("complementary", { name: /Fonte/ });
      await userEvent.click(await within(panel).findByRole("button", { name: "Tentar de novo" }));
      expect(await within(panel).findByText("Cinco dias úteis")).toHaveTextContent(
        "Cinco dias úteis",
      );
    });
  });
});

describe("conversation history", () => {
  it("cancels a pending restoration when starting a new conversation", async () => {
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url === "/api/sessions") return Promise.resolve(jsonResponse({ sessions: [] }));
        signal = init?.signal;
        return new Promise<Response>(() => {});
      }),
    );
    await renderAt("/?session=old");

    await waitFor(() => expect(signal?.aborted).toBe(false));
    await userEvent.click(screen.getByRole("button", { name: "Nova conversa" }));
    await screen.findByRole("heading", { name: "Olá, eu sou a Lina" });
    expect(signal?.aborted).toBe(true);
  });

  it("shows the error for an inaccessible session and lets the user start a new one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url === "/api/sessions"
            ? jsonResponse({ sessions: [] })
            : jsonResponse({ detail: "Conversa não encontrada." }, { status: 404 }),
        ),
      ),
    );
    await renderAt("/?session=expired");

    expect(await screen.findByRole("alert")).toHaveTextContent("Conversa não encontrada.");
    expect(screen.queryByRole("textbox", { name: "Pergunta" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Nova conversa" }));
    expect(await screen.findByRole("textbox", { name: "Pergunta" })).toBeEnabled();
  });

  it("lists a new conversation, restores its citations and continues with its original id", async () => {
    const posts: Array<{ session_id: string; question: string }> = [];
    const payload = finalPayload();

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url === "/api/chat") {
          posts.push(JSON.parse(String(init?.body)));
          return Promise.resolve(sseResponse([frame("final", payload)]));
        }
        const first = posts[0];
        if (url === "/api/sessions") {
          return Promise.resolve(
            jsonResponse({
              sessions: first ? [{ session_id: first.session_id, title: first.question }] : [],
            }),
          );
        }

        if (!first) throw new Error("Expected a saved conversation");
        expect(url).toBe(`/api/sessions/${first.session_id}/messages`);
        return Promise.resolve(
          jsonResponse({
            session_id: first.session_id,
            messages: [
              {
                created_at: "2026-10-28T12:00:00",
                reference_date: "2026-10-28",
                question: first.question,
                action: payload.answer.action,
                answer_text: payload.answer.answer,
                answer: payload.answer,
                trace_id: payload.trace_id,
                cache_hit: false,
              },
            ],
          }),
        );
      }),
    );

    const router = await renderAt("/?date=2026-10-28");
    const composer = await screen.findByRole("textbox", { name: "Pergunta" });
    await waitFor(() => expect(composer).toBeEnabled());
    await userEvent.type(composer, "Qual é o prazo?{Enter}");
    await screen.findByRole("button", { name: "Qual é o prazo?" });
    await waitFor(() => expect(router.state.location.search.session).toBe(posts[0]?.session_id));

    await userEvent.click(screen.getByRole("button", { name: "Nova conversa" }));
    await screen.findByRole("heading", { name: "Olá, eu sou a Lina" });
    await userEvent.click(screen.getByRole("button", { name: "Qual é o prazo?" }));
    await screen.findByRole("button", { name: /regulamento-v2\.md/ });
    expect(screen.getByRole("log")).toHaveTextContent("Qual é o prazo?");
    await userEvent.type(screen.getByRole("textbox", { name: "Pergunta" }), "E depois?{Enter}");
    await waitFor(() =>
      expect(posts[1]).toEqual({
        session_id: posts[0]?.session_id,
        question: "E depois?",
        reference_date: "2026-10-28",
      }),
    );
  });
});
