import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test/sse";
import { loadSourceDocuments } from "./source-document";

afterEach(() => vi.unstubAllGlobals());

function version(version: string, text: string) {
  return jsonResponse({
    doc_id: "regulamento",
    title: "Regulamento",
    version,
    effective_from: version === "1.0" ? "2025-01-01" : "2026-10-01",
    effective_until: null,
    status: "effective",
    is_effective: true,
    supersedes: null,
    superseded_by: null,
    reference_date: "2026-10-28",
    corpus_version: "abc",
    effective_version: version,
    items: [
      { item: "5.1", title: "Contexto", text: "Contexto sem citação." },
      { item: "5.2", title: "Prazo", text },
    ],
  });
}

describe("loadSourceDocuments", () => {
  it("loads each cited version once and preserves full context with only cited excerpts marked", async () => {
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.includes("/1.0?") ? version("1.0", "Prazo antigo.") : version("2.0", "Prazo atual."),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const document = await loadSourceDocuments(
      [
        {
          id: "old#5.2",
          docId: "regulamento",
          version: "1.0",
          item: "5.2",
          fileName: "regulamento-v1.md",
          excerpt: "Prazo antigo",
        },
        {
          id: "current#5.2",
          docId: "regulamento",
          version: "2.0",
          item: "5.2",
          fileName: "regulamento-v2.md",
          excerpt: "Prazo atual",
        },
      ],
      "2026-10-28",
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(document.version).toBeUndefined();
    expect(document.items).toEqual([
      {
        id: "1.0:5.1",
        number: "5.1",
        title: "Contexto",
        text: "Contexto sem citação.",
        excerpts: [],
        version: "1.0",
      },
      {
        id: "1.0:5.2",
        number: "5.2",
        title: "Prazo",
        text: "Prazo antigo.",
        excerpts: ["Prazo antigo"],
        version: "1.0",
      },
      {
        id: "2.0:5.1",
        number: "5.1",
        title: "Contexto",
        text: "Contexto sem citação.",
        excerpts: [],
        version: "2.0",
      },
      {
        id: "2.0:5.2",
        number: "5.2",
        title: "Prazo",
        text: "Prazo atual.",
        excerpts: ["Prazo atual"],
        version: "2.0",
      },
    ]);
  });
});
