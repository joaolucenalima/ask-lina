import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

function Example({ side }: { side?: "right" | "left" | "bottom" }) {
  return (
    <Sheet side={side}>
      <SheetTrigger>Abrir fonte</SheetTrigger>
      <SheetContent>
        <SheetTitle>regulamento-v2.md</SheetTitle>
        <SheetDescription>Versão 2.0</SheetDescription>
        <SheetClose aria-label="Fechar">X</SheetClose>
      </SheetContent>
    </Sheet>
  );
}

describe("Sheet", () => {
  it("opens, closes on Esc and returns focus to the trigger", async () => {
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "Abrir fonte" });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "regulamento-v2.md" });
    expect(dialog).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it("closes with the close button", async () => {
    render(<Example side="bottom" />);
    await userEvent.click(screen.getByRole("button", { name: "Abrir fonte" }));
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
