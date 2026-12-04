import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AnswerBlock } from "./answer-block";
import type { Source } from "./source-types";

const sources: Source[] = [
  { id: "a", fileName: "regulamento-v2.md", docId: "regulamento", version: "2.0", item: "5.2" },
  { id: "b", fileName: "taxas-v2.md", docId: "taxas", version: "2.0", item: "1.1" },
];

describe("AnswerBlock", () => {
  it("renders the prose, time and header", () => {
    render(<AnswerBlock text="O prazo é de cinco dias úteis." time="Hoje, 14:32" />);
    expect(screen.getByText("Lina")).toBeInTheDocument();
    expect(screen.getByText("O prazo é de cinco dias úteis.")).toBeInTheDocument();
    expect(screen.getByText("Hoje, 14:32")).toBeInTheDocument();
  });

  it("formats answeredFor as dd/mm/aaaa and shows the staff trace", () => {
    render(<AnswerBlock text="x" answeredFor="2026-09-15" traceId="7f3a9c21" />);
    expect(screen.getByText(/respondida para 15\/09\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/trace 7f3a9c21/)).toBeInTheDocument();
  });

  it("lists sources and reports the selected id", async () => {
    const onSelectSource = vi.fn();
    render(
      <AnswerBlock
        status="sources-kept"
        text="Mantive as mesmas fontes."
        sources={sources}
        selectedSourceId="regulamento"
        onSelectSource={onSelectSource}
      />,
    );
    expect(screen.getByText("Fontes")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Fontes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "regulamento-v2.md, 1 referência" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "taxas-v2.md, 1 referência" }));
    expect(onSelectSource).toHaveBeenCalledWith("taxas");
  });

  it("escalated without sources shows no FONTES block", () => {
    render(<AnswerBlock status="escalated" text="Vou chamar alguém." />);
    expect(screen.queryByText("Fontes")).toBeNull();
    expect(screen.getByRole("article")).toHaveAttribute("data-status", "escalated");
  });

  it("draft is a polite busy live region without typing dots once text arrives", () => {
    const { container } = render(<AnswerBlock status="draft" text="O prazo é" />);
    const live = container.querySelector("[aria-live='polite']");
    expect(live).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector("[data-slot='typing-indicator']")).toBeNull();
  });

  it("incomplete shows the fixed string and retries", async () => {
    const onRetry = vi.fn();
    render(<AnswerBlock status="incomplete" text="O prazo é" onRetry={onRetry} />);
    expect(screen.getByText(/A resposta foi interrompida\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("pending shows the preparing message", () => {
    render(<AnswerBlock status="pending" />);
    const message = screen.getByText("Lina está pensando");
    expect(message).toBeInTheDocument();
    expect(message).toHaveClass("text-small", "italic");
    expect(screen.getByText("Lina")).toBeInTheDocument();
    expect(screen.queryByText("A Lina está digitando")).not.toBeInTheDocument();
  });
});
