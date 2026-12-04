import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/api/api";
import { jsonResponse } from "@/test/sse";
import { getDocument, getDocumentsForDate } from "./documents";

afterEach(() => vi.unstubAllGlobals());

function dto(docId: string, version: string, overrides: Record<string, unknown> = {}) {
  return {
    doc_id: docId,
    title: docId.toUpperCase(),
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

function stubFetch(response: Response | (() => Response)) {
  const mock = vi.fn((_url: string) =>
    Promise.resolve(typeof response === "function" ? response() : response),
  );
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("getDocumentsForDate", () => {
  it("asks for the whole history and groups by the status from the API", async () => {
    const mock = stubFetch(
      jsonResponse({
        reference_date: "2027-01-15",
        corpus_version: "abc",
        documents: [
          dto("taxas", "1.0", { status: "superseded", is_effective: false, superseded_by: "2.0" }),
          dto("faq", "2.0", { status: "future", is_effective: false }),
          dto("kyc", "1.0"),
          dto("taxas", "2.0", { supersedes: "1.0" }),
          dto("regulamento", "1.0", { status: "superseded", is_effective: false }),
        ],
      }),
    );

    const { effective, other } = await getDocumentsForDate("2027-01-15");

    expect(mock.mock.calls[0]![0]).toBe(
      "/api/documents?reference_date=2027-01-15&include_history=true",
    );
    expect(effective.map((document) => document.ref)).toEqual(["taxas@2.0", "kyc@1.0"]);
    // Future versions come before superseded ones.
    expect(other.map((document) => document.ref)).toEqual([
      "faq@2.0",
      "regulamento@1.0",
      "taxas@1.0",
    ]);
    expect(other.find((document) => document.ref === "taxas@1.0")).toMatchObject({
      status: "superseded",
      supersededBy: "2.0",
      items: [{ number: "1.1", title: "Primeiro" }],
    });
  });

  it("rejects a response with an unexpected shape", async () => {
    stubFetch(jsonResponse({ documents: [{ doc_id: "x" }] }));
    await expect(getDocumentsForDate("2026-10-28")).rejects.toMatchObject({ status: 0 });
  });
});

describe("getDocument", () => {
  const version = {
    ...dto("regulamento", "1.0", {
      status: "superseded",
      is_effective: false,
      effective_until: "2026-09-30",
      superseded_by: "2.0",
    }),
    reference_date: "2026-10-28",
    corpus_version: "abc",
    effective_version: "2.0",
    items: [{ item: "5.2", title: "Prazo", text: "10 dias úteis." }],
  };

  it("maps the version to the reading model", async () => {
    const mock = stubFetch(jsonResponse(version));

    const document = await getDocument("regulamento@1.0", "2026-10-28");

    expect(mock.mock.calls[0]![0]).toBe(
      "/api/documents/regulamento/versions/1.0?reference_date=2026-10-28",
    );
    expect(document).toMatchObject({
      ref: "regulamento@1.0",
      status: "superseded",
      supersededBy: "2.0",
      effectiveVersion: "2.0",
      effectiveUntil: "2026-09-30",
      items: [{ number: "5.2", title: "Prazo", text: "10 dias úteis." }],
    });
  });

  it("is undefined on 404 and for a malformed reference, without a request", async () => {
    const mock = stubFetch(() => jsonResponse({ detail: "não encontrado" }, { status: 404 }));

    await expect(getDocument("regulamento@9.0", "2026-10-28")).resolves.toBeUndefined();
    await expect(getDocument("regulamento", "2026-10-28")).resolves.toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("throws other failures", async () => {
    stubFetch(jsonResponse({ detail: "x" }, { status: 503 }));
    await expect(getDocument("regulamento@1.0", "2026-10-28")).rejects.toBeInstanceOf(ApiError);
  });
});
