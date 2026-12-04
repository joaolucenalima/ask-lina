import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SourcePanel } from "./source-panel";

const items = [
  { number: "5.1", title: "Canais", text: "Use o canal digital." },
  { number: "5.2", title: "Prazo", text: "O prazo é de cinco dias úteis." },
];

describe("SourcePanel (docked)", () => {
  it("renders items, marks the highlighted one and focuses the heading", () => {
    render(
      <SourcePanel
        variant="docked"
        fileName="regulamento-v2.md"
        version="2.0"
        effectiveFrom="2026-10-01"
        items={items}
        highlightedItem="5.2"
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole("complementary", { name: /regulamento-v2\.md/ })).toBeInTheDocument();
    expect(screen.getByText("Versão 2.0 · vigente desde 01/10/2026")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "regulamento-v2.md" });
    expect(heading).toHaveFocus();
    expect(screen.getByRole("heading", { name: "5.2 Prazo" }).closest("li")).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("heading", { name: "5.1 Canais" }).closest("li")).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("highlights only a cited excerpt while preserving its surrounding item text", () => {
    render(
      <SourcePanel
        variant="docked"
        fileName="regulamento-v2.md"
        items={[
          {
            number: "5.2",
            title: "Prazo",
            text: "O PRAZO   é de cinco dias úteis, contados do pedido.",
            excerpt: "é de cinco dias úteis",
          },
        ]}
        onClose={() => {}}
      />,
    );

    const marked = screen.getByText("é de cinco dias úteis");
    expect(marked.tagName).toBe("MARK");
    expect(screen.getByText(/O PRAZO/)).toBeInTheDocument();
    expect(screen.getByText(/, contados do pedido\./)).toBeInTheDocument();
  });

  it("marks each citation in an item and does not color the full item container", () => {
    const { container } = render(
      <SourcePanel
        variant="docked"
        fileName="x.md"
        items={[
          {
            number: "1.1",
            title: "Regra",
            text: "O prazo é de cinco dias úteis e o pedido precisa ser registrado.",
            excerpts: ["cinco dias úteis", "pedido precisa ser registrado"],
          },
        ]}
        onClose={() => {}}
      />,
    );

    expect(container.querySelectorAll("mark")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "1.1 Regra" }).closest("li")).not.toHaveClass(
      "bg-source-highlight",
    );
  });

  it("colors citations in both versions and only marks the first cited item as current", () => {
    render(
      <SourcePanel
        variant="docked"
        fileName="regulamento-v2.md"
        highlightedItem="5.2"
        highlightedVersion="2.0"
        items={[
          {
            version: "2.0",
            number: "5.2",
            title: "Prazo",
            text: "Cinco dias úteis.",
            excerpt: "Cinco dias",
          },
          {
            version: "1.0",
            number: "5.2",
            title: "Prazo",
            text: "Dez dias úteis.",
            excerpt: "Dez dias",
          },
        ]}
        onClose={() => {}}
      />,
    );

    const latest = screen.getByRole("heading", { name: "Versão 2.0 · 5.2 Prazo" }).closest("li");
    const earlier = screen.getByRole("heading", { name: "Versão 1.0 · 5.2 Prazo" }).closest("li");
    expect(latest).toHaveClass("bg-source-highlight/30");
    expect(earlier).toHaveClass("bg-source-highlight/30");
    expect(latest).toHaveAttribute("aria-current", "true");
    expect(earlier).not.toHaveAttribute("aria-current");
    expect(screen.getByText("Cinco dias").tagName).toBe("MARK");
    expect(screen.getByText("Dez dias").tagName).toBe("MARK");
  });

  it("closes with the button and with Esc", async () => {
    const onClose = vi.fn();
    render(<SourcePanel variant="docked" fileName="x.md" items={items} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("loading shows 6 skeletons", () => {
    const { container } = render(
      <SourcePanel variant="docked" state="loading" fileName="x.md" onClose={() => {}} />,
    );
    expect(container.querySelectorAll("[data-slot='skeleton']")).toHaveLength(6);
  });

  it("error shows the message and retries", async () => {
    const onRetry = vi.fn();
    render(
      <SourcePanel
        variant="docked"
        state="error"
        fileName="x.md"
        onClose={() => {}}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("Não consegui abrir o documento.")).toBeInTheDocument();
    expect(
      screen.getByText("Confira a conexão e tente de novo. Sua conversa continua aqui."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when closed", () => {
    render(<SourcePanel variant="docked" open={false} fileName="x.md" onClose={() => {}} />);
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("SourcePanel (sheet)", () => {
  it("is a modal dialog that closes with Esc", async () => {
    const onClose = vi.fn();
    render(
      <SourcePanel
        variant="sheet"
        fileName="regulamento-v2.md"
        versionLabel="Versão 2.0"
        items={items}
        highlightedItem="5.2"
        onClose={onClose}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "regulamento-v2.md" });
    expect(dialog).toHaveAttribute("data-side", "bottom");
    expect(screen.getByText("Versão 2.0")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
