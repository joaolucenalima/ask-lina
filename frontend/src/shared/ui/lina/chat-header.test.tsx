import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ChatHeader } from "./chat-header";

describe("ChatHeader reference date", () => {
  it("is a static pill without onReferenceDateChange", () => {
    render(<ChatHeader referenceDate="2026-10-28" />);
    expect(screen.getByText("28/10/2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Alterar a data/ })).toBeNull();
  });

  it("opens a pt-BR calendar, applies the clicked day and returns focus to the pill", async () => {
    const onChange = vi.fn();
    render(<ChatHeader referenceDate="2026-10-28" onReferenceDateChange={onChange} />);
    const pill = screen.getByRole("button", {
      name: "Alterar a data de referência. Respostas válidas em 28/10/2026",
    });
    await userEvent.click(pill);

    expect(await screen.findByRole("combobox", { name: "Escolha o mês" })).toHaveDisplayValue(
      "outubro",
    );
    expect(screen.getByRole("combobox", { name: "Escolha o ano" })).toHaveDisplayValue("2026");
    expect(screen.getByRole("gridcell", { selected: true })).toHaveTextContent("28");
    // Week starts on Sunday.
    const weekdays = screen.getAllByText(/^(dom|seg|ter|qua|qui|sex|sab)$/);
    expect(weekdays.map((node) => node.textContent)).toEqual([
      "dom",
      "seg",
      "ter",
      "qua",
      "qui",
      "sex",
      "sab",
    ]);

    await userEvent.click(screen.getByRole("button", { name: /, 1 de outubro/ }));
    // No UTC shift: day 1 stays 2026-10-01.
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-10-01");
    await vi.waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
    expect(pill).toHaveFocus();
  });

  it("closes on Escape without changing the date", async () => {
    const onChange = vi.fn();
    render(<ChatHeader referenceDate="2026-10-28" onReferenceDateChange={onChange} />);
    const pill = screen.getByRole("button", { name: /Alterar a data/ });
    await userEvent.click(pill);
    await screen.findByRole("grid");

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
    expect(pill).toHaveFocus();
  });
});
