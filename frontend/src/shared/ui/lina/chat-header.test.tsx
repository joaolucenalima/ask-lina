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

  it("opens the picker, confirms with Enter and returns focus to the pill", async () => {
    const onChange = vi.fn();
    render(<ChatHeader referenceDate="2026-10-28" onReferenceDateChange={onChange} />);
    const pill = screen.getByRole("button", {
      name: "Alterar a data de referência. Respostas válidas em 28/10/2026",
    });
    await userEvent.click(pill);

    const field = await screen.findByRole("textbox", { name: "Data de referência" });
    expect(field).toHaveValue("28/10/2026");
    await userEvent.clear(field);
    await userEvent.type(field, "15092026{Enter}");

    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-09-15");
    await vi.waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(pill).toHaveFocus();
  });

  it("closes on Escape without changing the date and blocks an incomplete date", async () => {
    const onChange = vi.fn();
    render(<ChatHeader referenceDate="2026-10-28" onReferenceDateChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Alterar a data/ }));
    const field = await screen.findByRole("textbox", { name: "Data de referência" });
    await userEvent.clear(field);
    await userEvent.type(field, "1509{Enter}");
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });
});
