import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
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
    vi.fn(() =>
      Promise.resolve(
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

    const item = (number: string, text: string) =>
      jsonResponse({
        reference_date: "2026-10-28",
        chunk_id: `regulamento@2.0#${number}`,
        doc_id: "regulamento",
        doc_title: "Regulamento",
        version: "2.0",
        item: number,
        title: number === "5.2" ? "Prazo de resposta" : "Outro item",
        text,
        status: "effective",
        is_effective: true,
        effective_from: "2026-10-01",
        effective_until: null,
        superseded_by: null,
        document_items: [
          { item: "5.1", title: "Outro item" },
          { item: "5.2", title: "Prazo de resposta" },
        ],
      });

    it("opens from a citation with the cited version and date, highlights the item, and closes", async () => {
      const fetchMock = vi.fn((url: string) => {
        if (url === "/api/chat") {
          return Promise.resolve(sseResponse([frame("final", finalPayload())]));
        }
        if (url.includes("/items/5.2?")) return Promise.resolve(item("5.2", "Cinco dias úteis."));
        return Promise.resolve(item("5.1", "Texto do outro item."));
      });
      vi.stubGlobal("fetch", fetchMock);
      const router = await renderAt("/?date=2026-10-28");
      await userEvent.type(
        await screen.findByRole("textbox", { name: "Pergunta" }),
        "prazo{Enter}",
      );
      await userEvent.click(await screen.findByRole("button", { name: /regulamento-v2\.md/ }));

      const panel = await screen.findByRole("complementary", { name: "Fonte: regulamento-v2.md" });
      expect(await within(panel).findByText("Cinco dias úteis.")).toBeInTheDocument();
      expect(
        within(panel).getByText(/Versão 2\.0 · vigente desde 01\/10\/2026/),
      ).toBeInTheDocument();
      expect(await within(panel).findByText("Texto do outro item.")).toBeInTheDocument();
      expect(panel.querySelector("[data-highlighted]")).toHaveTextContent("5.2 Prazo de resposta");
      expect(router.state.location.search).toMatchObject({ source: "regulamento@2.0#5.2" });
      const itemUrls = fetchMock.mock.calls
        .map(([url]) => url)
        .filter((url) => url.includes("/items/"));
      expect(itemUrls[0]).toBe(
        "/api/documents/regulamento/items/5.2?reference_date=2026-10-28&version=2.0",
      );

      await userEvent.click(within(panel).getByRole("button", { name: "Fechar" }));
      expect(screen.queryByRole("complementary", { name: /Fonte/ })).toBeNull();
      expect(router.state.location.search).not.toHaveProperty("source");
    });

    it("shows the error state and retries", async () => {
      let itemCalls = 0;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url === "/api/chat") {
            return Promise.resolve(sseResponse([frame("final", finalPayload())]));
          }
          itemCalls += 1;
          return Promise.resolve(
            itemCalls === 1
              ? jsonResponse({ detail: "x" }, { status: 503 })
              : item("5.2", "Cinco dias úteis."),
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
      expect(await within(panel).findByText("Cinco dias úteis.")).toBeInTheDocument();
    });
  });
});
