import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CorpusDocument, DocumentSummary } from "../../model/documents";
import { DocumentReading } from "./document-reading";
import { DocumentsList } from "./documents-list";

function makeDocument(overrides: Partial<CorpusDocument>): CorpusDocument {
  return {
    ref: "taxas@1.0",
    docId: "taxas",
    title: "Tabela de Taxas",
    version: "1.0",
    effectiveFrom: "2026-01-01",
    effectiveUntil: "2026-12-31",
    status: "effective",
    supersedes: null,
    supersededBy: null,
    effectiveVersion: null,
    items: [{ number: "1.1", title: "Extrato", text: "R$ 18" }],
    ...overrides,
  };
}

const taxasV1 = makeDocument({});
const taxasV1Superseded = makeDocument({
  status: "superseded",
  supersededBy: "2.0",
  effectiveVersion: "2.0",
});
const taxasV2 = makeDocument({
  ref: "taxas@2.0",
  version: "2.0",
  effectiveFrom: "2027-01-01",
  effectiveUntil: null,
  supersedes: "1.0",
});
const taxasV2Future = { ...taxasV2, status: "future" as const, effectiveVersion: "1.0" };
const faqV1Future = makeDocument({
  ref: "faq@1.0",
  docId: "faq",
  title: "FAQ",
  effectiveFrom: "2026-10-01",
  effectiveUntil: null,
  status: "future",
});
const link = <a href="/x" />;
const summary = (document: CorpusDocument): DocumentSummary => document;

describe("DocumentsList", () => {
  it("shows status pills only on non-effective cards", () => {
    render(
      <DocumentsList
        effective={[summary(taxasV1)]}
        other={[summary(taxasV2Future)]}
        referenceDate="2026-06-01"
        renderDocumentLink={() => link}
      />,
    );
    const pills = screen.getAllByText("Futura");
    expect(pills).toHaveLength(1);
    expect(screen.queryByText("Substituída")).toBeNull();
    expect(within(screen.getAllByRole("listitem")[0]!).queryByText("Futura")).toBeNull();
  });

  it("marks superseded cards and names the successor", () => {
    render(
      <DocumentsList
        effective={[summary(taxasV2)]}
        other={[summary(taxasV1Superseded)]}
        referenceDate="2027-02-01"
        renderDocumentLink={() => link}
      />,
    );
    expect(screen.getByText("Substituída")).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByText(/substituída pela 2\.0 em 01\/01\/2027/)).toBeInTheDocument();
    expect(screen.queryByText("Futura")).toBeNull();
  });
});

describe("DocumentReading notice", () => {
  const base = { backLink: link, effectiveVersionLink: link };

  it("superseded: neutral alert with successor and action", () => {
    render(<DocumentReading {...base} document={taxasV1Superseded} />);
    const alert = screen.getByRole("status");
    expect(alert).toHaveAttribute("data-tone", "neutral");
    expect(alert).toHaveTextContent("Esta versão foi substituída pela 2.0 em 01/01/2027.");
    expect(screen.getByRole("link", { name: "Ver versão em vigor" })).toBeInTheDocument();
  });

  it("future with an effective version: info alert", () => {
    render(<DocumentReading {...base} document={taxasV2Future} />);
    const alert = screen.getByRole("status");
    expect(alert).toHaveAttribute("data-tone", "info");
    expect(alert).toHaveTextContent("Esta versão entra em vigor em 01/01/2027.");
    expect(alert).toHaveTextContent("Até lá vale a 1.0.");
    expect(screen.getByRole("link", { name: "Ver versão em vigor" })).toBeInTheDocument();
  });

  it("future without an effective version: no action", () => {
    render(<DocumentReading backLink={link} document={faqV1Future} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ainda não há versão em vigor deste documento.",
    );
    expect(screen.queryByRole("link", { name: "Ver versão em vigor" })).toBeNull();
  });

  it("effective: no notice", () => {
    render(<DocumentReading backLink={link} document={taxasV1} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
